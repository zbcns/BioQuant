(() => {
 const title = (card) => card.querySelector('h2')?.textContent.trim() ?? '';
 function arrange(id, resultIds = []) {
  const [workspace, settings] = document.getElementById(id).children;
  const param = Array.from(workspace.children).find(card => title(card) === '参数');
  if (param) settings.prepend(param);
  for (const resultId of resultIds) {
   const card = document.getElementById(resultId)?.closest('.card');
   if (card) workspace.append(card);
  }
  workspace.setAttribute('aria-label', '主图与分析结果');
  settings.setAttribute('aria-label', '分析参数与设置');
 }
 arrange('wbWrap', ['profileCanvas', 'resultCard']);
 arrange('ifWrap', ['ifColoc']);
 arrange('qpcrWrap', ['qpcrResult', 'qpcrChart']);
})();
