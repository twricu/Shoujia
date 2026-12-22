// 里程碑 M1 的范围（D04 §1）：下面这些内容本版不含，对应的按钮也不显示。
// 做 M2 时逐项打开并补上规则。

/** M1 不能建的建筑 */
export const M1_HIDDEN_BUILDINGS: readonly string[] = ['infirmary', 'wall'];
/** M1 的终点：首次占领这个据点（不进入第二阶段） */
export const M1_GOAL_SITE = 'S10';
