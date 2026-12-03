export function resolveExecutionSettings(selection, catalog) {
  const model = selection.model || catalog.defaultModel;
  const info = catalog.models.find(item => item.model === model);
  if (selection.model && !info) throw new Error("所选模型当前不可用，请刷新模型列表后重新选择。");
  const reasoningEffort = selection.reasoningEffort || (selection.model ? info?.defaultReasoningEffort : catalog.defaultReasoningEffort) || info?.defaultReasoningEffort;
  if (selection.reasoningEffort && !info?.supportedReasoningEfforts.some(item => item.reasoningEffort === reasoningEffort)) throw new Error("所选模型不支持这个 effort，请重新选择思考强度。");
  return { ...(model ? { model } : {}), ...(reasoningEffort ? { reasoningEffort } : {}) };
}
