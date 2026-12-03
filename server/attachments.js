import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';

export function createAttachments(directory, { projectLimit = 500 * 1024 ** 2, totalLimit = 2 * 1024 ** 3, projectFolders = () => [] } = {}) {
  const root = path.join(directory, 'attachments');
  const key = value => createHash('sha256').update(String(value)).digest('hex');
  function usage(dir) {
    if (!fs.existsSync(dir)) return 0;
    return fs.readdirSync(dir, { withFileTypes: true }).reduce((sum, item) => sum + (item.isDirectory() ? usage(path.join(dir, item.name)) : item.isFile() ? fs.statSync(path.join(dir, item.name)).size : 0), 0);
  }
  const projectUsage = project => [...new Set([key(project), ...projectFolders(project).filter(value => /^[a-f0-9]{64}$/.test(value))])].reduce((sum, value) => sum + usage(path.join(root, value)), 0);
  function absolute(image) {
    if (!/^attachments\/[a-f0-9]{64}\/[a-f0-9]{64}\/[a-f0-9-]{36}\.png$/.test(image?.relativePath || '')) throw new Error('图片路径无效。');
    const filename = path.join(fs.realpathSync(directory), image.relativePath);
    // Managed files must never escape through a symlink.
    if (fs.realpathSync(filename) !== filename) throw new Error('图片路径不是受管文件。');
    return filename;
  }
  function write(image, project, noteId) {
    if (!image?.base64) throw new Error('缺少图片内容。');
    if (image.base64.length > 15 * 1024 ** 2) throw new Error('单张图片不能超过10MB。');
    const bytes = Buffer.from(image.base64, 'base64');
    if (bytes.length > 10 * 1024 ** 2 || !bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) throw new Error('仅支持10MB以内的PNG图片。');
    if (projectUsage(project) + bytes.length > projectLimit || usage(root) + bytes.length > totalLimit) throw new Error('图片空间已满，请先清理已完成任务的附件。');
    const id = randomUUID();
    const relativePath = `attachments/${key(project)}/${key(noteId)}/${id}.png`;
    const filename = path.join(directory, relativePath);
    fs.mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
    const canonical = path.join(fs.realpathSync(directory), relativePath);
    if (fs.realpathSync(path.dirname(filename)) !== path.dirname(canonical)) throw new Error("图片目录不能是符号链接。");
    fs.writeFileSync(filename, bytes, { flag: 'wx', mode: 0o600 });
    return { id, relativePath, width: image.width, height: image.height, bytes: bytes.length, source: image.source || 'screenshot', capturedAt: image.capturedAt || new Date().toISOString() };
  }
  const pixels = image => image?.relativePath ? { ...image, base64: fs.readFileSync(absolute(image)).toString('base64') } : image;
  function remove(image) { if (image?.relativePath) { try { const filename = absolute(image); fs.unlinkSync(filename); for (const dir of [path.dirname(filename), path.dirname(path.dirname(filename))]) { if (!fs.readdirSync(dir).length) fs.rmdirSync(dir); } } catch (error) { if (error.code !== 'ENOENT') throw error; } } }
  return { write, pixels, absolute, remove, usage: project => ({ bytes: projectUsage(project), projectLimit, totalBytes: usage(root), totalLimit }) };
}
