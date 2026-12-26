import type { ControllerModelCatalog, ControllerModelOption, LocalSnapshot } from "../../superagent/local-protocol.ts";
import type { TuiPendingQuestion, TuiQuestionAnswer } from "./types.ts";

type Ask = (form: TuiPendingQuestion, draft?: string) => Promise<TuiQuestionAnswer>;

export async function chooseRoleModel(catalog: ControllerModelCatalog, snapshot: LocalSnapshot, ask: Ask) {
  const { models, roleModels } = catalog;
  const providers = new Map<string, string>();
  for (const { provider } of models) {
    if (!provider) continue;
    const previous = providers.get(provider.label);
    providers.set(provider.label, previous === undefined || previous === provider.id ? provider.id : "");
  }
  const providerName = (model: ControllerModelOption) => {
    const provider = model.provider;
    if (!provider) return "";
    return providers.get(provider.label) ? provider.label : provider.label + "（" + provider.id + "）";
  };
  const modelName = (model: ControllerModelOption) => [providerName(model), model.id].filter(Boolean).join(" · ");
  const purposes = [
    { value: "worker", label: "分身执行任务" },
    { value: "report", label: "汇报任务结果" },
    { value: "compact", label: "压缩主控对话" },
    ...(snapshot.clones ?? []).filter((clone) => clone.status !== "retired").map((clone) => {
      const project = snapshot.projects?.find((item) => item.id === clone.projectId)?.name;
      return { value: "clone:" + clone.id, label: "克隆体 · " + clone.name + "（" + (project ?? "通用") + "）" };
    })
  ];
  const inherit = (key: string) => key.startsWith("clone:") ? "继承分身模型" : "继承主控模型";
  const current = (key: string) => {
    const target = roleModels?.[key];
    if (!target) return roleModels ? inherit(key) : undefined;
    const model = models.find((item) => item.id === target.model && item.provider?.id === target.provider);
    return [model ? modelName(model) : [target.provider, target.model].filter(Boolean).join(" · "), target.effort].filter(Boolean).join(" · ");
  };
  const result = await ask({
    header: "按用途设置模型", question: "选择要修改的用途", confirmLabel: "下一步",
    choices: purposes.map((item) => ({ ...item, description: current(item.value) }))
  });
  const role = purposes.find((item) => item.value === result.selectedChoice);
  if (!role) return;

  const saved = roleModels?.[role.value];
  const selected = models.find((item) => saved?.model === item.id && saved.provider === item.provider?.id);
  const command = "/model role " + role.value + " ";
  let model: ControllerModelOption | undefined;
  let draft = "";
  while (!model) {
    const matches = draft ? models.filter((item) => item.id === draft) : [];
    if (matches.length === 1) {
      model = matches[0];
      break;
    }
    const list = matches.length ? matches : models;
    const candidates = selected && list.includes(selected) ? [selected, ...list.filter((item) => item !== selected)] : list;
    const answer = await ask({
      header: role.label, confirmLabel: "确定", allowCustom: true,
      question: matches.length ? "多个渠道提供该模型，请选择渠道" : draft ? "找不到该模型，请重新输入或从列表选择" : "选择模型，或输入模型名",
      choices: [
        ...(!matches.length ? [{ value: "auto", label: inherit(role.value), description: "确定后直接保存" }] : []),
        ...candidates.map((item, index) => ({ value: String(index), label: modelName(item),
          description: item === selected ? "当前" : undefined }))
      ],
      focusedIndex: !matches.length && candidates.length ? 1 : 0
    }, matches.length ? "" : draft);
    if (answer.cancelled) return;
    if (answer.customAnswer) {
      draft = answer.customAnswer;
    } else if (answer.selectedChoice === "auto") {
      return { command: command + "auto", summary: role.label + " · " + inherit(role.value) };
    } else if (answer.selectedChoice) {
      model = candidates[Number(answer.selectedChoice)];
    } else return;
  }

  const levels = model.effortLevels ?? [];
  const previous = model === selected ? saved?.effort : undefined;
  const effort = await ask({
    header: role.label + " · " + modelName(model), question: levels.length ? "选择模型思考档位" : "使用模型默认设置",
    choices: [{ label: "模型默认", value: "default" }, ...levels.map((level) => ({ label: level, value: level }))],
    focusedIndex: previous ? levels.indexOf(previous) + 1 : 0, confirmLabel: "保存"
  });
  if (!effort.selectedChoice) return;
  const channel = model.provider ? "--channel " + model.provider.id + " " : "";
  const level = effort.selectedChoice === "default" ? "" : effort.selectedChoice;
  return {
    command: command + channel + model.id + (level ? " --effort " + level : ""),
    summary: role.label + " · " + modelName(model) + " · " + (level || "模型默认")
  };
}
