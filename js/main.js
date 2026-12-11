// main.js：主循环与初始化入口。
"use strict";

/* ========== 主循环与入口 ========== */

// 主循环只负责算 dt、调用更新、调用渲染，不写具体逻辑
// 每个 t0 与紧随其后的 pe 是一对探针：探针关着时 pt() 返回 0、pe() 立刻返回，等于没这段代码
function frame(ts) {
  const scriptStart = performance.now();  // 脚本耗时起点：包住本帧全部更新与渲染，读数里的「脚本」就是它
  const dt = state.lastTs ? Math.min((ts - state.lastTs) / 1000, 0.1) : 0; // 钳制 dt，避免切回标签页时跳变
  state.lastTs = ts;
  let t0 = pt(); updateCamera(dt); updateSlotAnim(dt); updateSlotTip(dt); updateStackPanelTransform(); updateSearchFlash(dt); syncSearchPanel(); pe("相机与选项槽", t0);  // 堆叠设置框每帧按相机重摆，平移缩放时才会跟着地图走；查找框钉在视口右上角，闪光按帧推进
  // 每帧只重建一次活跃表：这一帧里所有「还要推进、还要单独画」的元件都从这张小表上走
  // 判据读的是此刻的真实状态，所以上一帧的输入改了什么，这一帧立刻就照顾到
  t0 = pt(); rebuildActiveEls(); pe("重建活跃表", t0);
  t0 = pt(); updateDeletions(dt);
  // 有元件刚放完消失动画就统一压实一次：摘掉之后元件下标全变，活跃表要跟着重建
  if (S.pendingCompact) { compactElements(); rebuildActiveEls(); }
  pe("删除与压实", t0);
  t0 = pt(); updateElementRotations(dt); updateSelectionAnim(dt); updateLampAnim(dt); updateMoveAnim(dt); updateOrbit(dt);
  pe("元件动画推进", t0);
  // 列表上的未保存标记：每帧只做一次布尔比较，状态真变了才去动那一行
  t0 = pt(); syncSidebarDirty(); pe("侧栏未保存标记", t0);
  if (CONFIG.touchMode) touchAutosaveTick();   // 触屏主存档：有改动就排一次延后保存，每帧只做一次布尔判断
  t0 = pt(); stepSimulation(dt); pe("电路结算", t0);  // 按固定步长推进微帧时钟，本帧结算几个微帧由它决定
  t0 = pt(); updateGhost(dt); updateGhostRotation(dt); pe("虚影", t0);
  // 静止判定放在全部更新之后：静止、上帧也静止、又没有待重绘的变更时，整帧跳过渲染
  // 动画收尾那一帧上帧还不是静止，所以最终状态一定会被画出来，不会卡在中间态
  t0 = pt(); const settled = isSceneSettled(); pe("静止判定", t0);
  if (S.sceneDirty || !settled || !S.prevSettled) { render(); pcount("渲染帧", 1); }
  else pcount("跳帧", 1);
  S.prevSettled = settled;
  S.sceneDirty = false;
  markBootFrame();   // 首帧到此画完，遮挡层可以走了；boot.js 只认第一次，之后每帧再报都立刻回头
  const scriptEnd = performance.now();
  accumulatePerf(ts, scriptEnd - scriptStart);  // 读数只统计脚本耗时，浏览器的合成与空闲时间不计在内
  profReport(ts, scriptEnd - scriptStart);  // 探针开启时按阶段输出明细；关闭时它只做一次布尔判断
  requestAnimationFrame(frame);
}

// 初始化：拿上下文 → 调尺寸 → 竖栏的外观与列表 → 复位视图 → 建元件层 → 注入简介浮层外观 → 绑事件 → 启动主循环
function init() {
  // 第一句先自检关键依赖：缺一个就在控制台点名，页面只留一句「文件错误」，
  // 避免后续一连串「未定义」把真正缺失的那个文件盖住
  const depsOk = checkStartupDeps([
    { name: "CONFIG", file: "js/config.js", present: () => typeof CONFIG !== "undefined" },
    { name: "COLOR", file: "js/config.js", present: () => typeof COLOR !== "undefined" },
    { name: "state", file: "js/state.js", present: () => typeof state !== "undefined" },
    { name: "getWorkspaceRoot", file: "js/workspace.js", present: () => typeof getWorkspaceRoot === "function" },
    { name: "setupSidebarTree", file: "js/sidebar.js", present: () => typeof setupSidebarTree === "function" },
    { name: "initPanelDom", file: "js/render-panel.js", present: () => typeof initPanelDom === "function" },
    { name: "initElementLayer", file: "js/ghost.js", present: () => typeof initElementLayer === "function" },
    { name: "stepSimulation", file: "js/circuit.js", present: () => typeof stepSimulation === "function" },
    { name: "render", file: "js/camera.js", present: () => typeof render === "function" },
    { name: "setupInput", file: "js/input.js", present: () => typeof setupInput === "function" }
  ]);
  if (!depsOk) { document.body.textContent = "文件错误"; return; }
  // 自检通过后才摆遮挡层：它必须从第一帧起就在，晚了就盖不住「画布还空着、竖栏还没摆好」的那一瞬
  initBootScreen();
  // 触屏模式：先在 body 上挂标记，样式表据此撤掉文件侧栏与整块工作区按钮
  if (CONFIG.touchMode) document.body.classList.add("touch-mode");
  S.canvas = document.getElementById("gridCanvas");
  S.ctx = S.canvas.getContext("2d");
  resizeCanvas();
  initSidebarDom();  // 先把竖栏的宽度定下来：复位视图时要按「让出竖栏之后」的视口居中
  if (!CONFIG.touchMode) {
    initWorkspaceBar();  // 工作区按钮：顶部「导入、绑定」，列表标题行「读入、写出」
    setupSidebarTree();  // 再把存档列表画出来并接上开合；列表读的是浏览器内部工作区
  }
  resetView();
  initElementLayer();
  initPanelDom();       // 顶部面板与底栏：建槽与按钮、注入配色变量、摆位置，交互与状态同步交给 slots.js
  initSlotTipDom();
  initToastDom();        // 屏幕中间的小提示框：外观只注入一次，之后由 showToast 负责写话与淡出
  initSyncDialogDom();   // 同步到文件夹前的删除确认弹窗：骨架只建一次，每次只换里面的清单
  initSettingsPanelDom();
  initTutorialPanelDom();
  initTextEditorDom();   // 文本编辑器只建一次，双击 .txt / .md 时直接把它摆出来
  initConfirmPanelDom();  // 确认弹窗的外观与两个作答按钮，与教程弹窗同一套底板，只做一次
  initStackPanelDom();    // 堆叠设置框：控件绑定与外观注入，只做一次，之后开关只改显隐
  initSearchDom();        // 查找设置框：外观与按钮绑定，只做一次，之后开关只改显隐
  initLabelEditorDom();   // 元件标签的输入框：外观与确认弹窗同一套，键盘与两个按钮都只在这一处绑定
  initTextField();        // 浮动文本的原地输入框：内容变化、输入法三段、两个按键与失焦都只在这一处绑定
  setupDebugPanel();
  setupInput();
  // 先把上次用过的文件句柄读回内存，读完再检查「是不是从首页接着打开一份存档」
  // 顺序不能颠倒：接着打开那一步要把这份句柄接成「当前文件」，句柄还没读回来就接不上
  // 不在首页跳过来时它只是照常把句柄读回内存，供系统选择器定起始目录，与启动流程没别的牵连
  // 存档接完再把上次的工作区句柄读回来并试着接着打开：两件事互不依赖，但都会重画竖栏，
  // 串起来跑读起来是「先接手上的文档、再接手边的文件夹」这样一条线，也不会出现列表被前后画两遍
  // 先读回绑定文件夹与基线清单，再读上次的文件句柄定选择器的起点；
  // 接着打开首页送来的存档（它要写进工作区），或按首页的「新建」在工作区里建一份空存档，最后把内部工作区铺进列表
  // 触屏模式没有文件可接：直接把浏览器里的那份主存档铺回来，之后改动由自动保存接管
  // 桌面模式走文件链路：读回绑定文件夹与基线清单、接着打开首页送来的存档、再铺内部工作区
  if (CONFIG.touchMode) {
    setupTouchAutosave();
    loadTouchScene();
    maybeShowTouchTutorial();   // 第一次在触屏设备上打开时，带着用户亲手走一遍基本手势
  } else {
    loadWorkspaceState().then(loadPickerHandle).then(resumePendingScene).then(resumeNewScene).then(resumeWorkspace);
  }
  requestAnimationFrame(frame);
  // 自带的 MiSans 排在样式表之后取：@font-face 就登记在那份样式表里，它没到之前点名取字只会立刻返回空
  // 取到之后标一次脏，下一帧按 MiSans 重画首帧上那些字；顺带报一句「字体落定」给遮挡层
  // 取不到字体也不耽误页面先跑起来，遮挡层那边另有兜底时间
  whenBootCssReady().then(loadUIFonts).then(() => { S.sceneDirty = true; markBootFonts(); });
}

init();
