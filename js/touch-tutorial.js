// touch-tutorial.js：触屏设备第一次进入时的动手教程。
// 不摆一页说明文字，而是自动切到光源，让用户亲手放、点亮、转向、长按删除；
// 每一步用一个贴着目标的提示气泡和一枚会按下变深变大的透明圆形来示范手势。
"use strict";

/* ========== 教程状态 ========== */

const TT_KEY = "laser-gate.touchWalkSeen";   // string：完成过教程的标记，存 localStorage

const TT = {
  open: false,        // boolean：教程是否正在走流程
  step: 0,            // number：0 未开始，1 放光源，2 点亮，3 向右划转，4 长按删除
  targetId: -1,       // number：教程让用户放下的那盏光源的内部编号，-1 表示还没放
  knownIds: null,     // Object|null：进入教程前已有的光源编号，用来认出「新放下的那一盏」
  dir0: 0,            // number：第三步开始时光源的朝向，朝向一变就算划动成功
  savedSlot: -1,      // number：进教程前选中的槽，结束时还原，-1 表示没接管过
  timer: 0,           // number：轮询句柄，0 表示没在跑
  layer: null,        // HTMLElement|null：手势图示层（透明圆与气泡）
  finger: null,       // HTMLElement|null：跟随手势的透明圆形
  bubble: null,       // HTMLElement|null：贴目标的提示气泡
  bubbleText: null,   // HTMLElement|null：气泡里的文字，跳过按钮单独放，换字时不会把它冲掉
  skipBtn: null       // HTMLElement|null：第一步气泡下方的「跳过教程」按钮
};

/* ========== 入口 ========== */

// 第一次打开编辑器时问一下本机有没有看完过；看完就什么都不做，否则直接开始，不再先摆一页说明
function maybeShowTouchTutorial() {
  if (!CONFIG.touchMode) return;
  let seen = false;
  try { seen = localStorage.getItem(TT_KEY) === "1"; } catch (err) { seen = false; }
  if (seen) return;
  TT.open = true;
  TT.savedSlot = S.slotSelectedIndex;
  ttBuildLayer();
  ttEnterStep(1);
}

/* ========== 逐步引导 ========== */

// 进入某一步：该切工具就切工具，该换气泡与手势就换，然后开始轮询用户有没有做完
function ttEnterStep(step) {
  TT.step = step;
  ttClearWatch();
  if (step === 1) {
    // 自动切到光源槽：用户不需要先在一排图标里找到它
    const lightSlot = ELEMENT_SLOT_BASE + PANEL_SLOT_TYPES.indexOf("light");
    if (S.slotSelectedIndex !== lightSlot) setSelectedSlot(lightSlot);
    // 记住场景里原有的光源，轮询时只认之后新出现的那一盏
    TT.knownIds = {};
    for (let i = 0; i < S.elements.length; i++) {
      if (S.elements[i].typeId === "light") TT.knownIds[S.elements[i].id] = true;
    }
    TT.targetId = -1;
    // 圆圈落在视口正中的那个格子的格心上，而不是屏幕像素的中点，用户照着点就正好放下一格元件
    const vp = getViewport();
    const wx = cellCenterX(screenToWorldX(vp.x + vp.w / 2));
    const wy = cellCenterY(screenToWorldY(vp.y + vp.h / 2));
    const x = worldToScreenX(wx);
    const y = worldToScreenY(wy);
    ttSetBubble("点击屏幕即可放置元件。", x, y);
    ttSetFinger(x, y, "tap");
    TT.timer = setInterval(ttTick, 150);
    return;
  }
  const el = ttTarget();
  if (el === null) {
    // 光源在途中被删掉了：退回第一步，让用户重新放一盏
    ttEnterStep(1);
    return;
  }
  const pos = ttScreenOf(el);
  if (step === 2) {
    ttSetBubble("点击光源即可打开。", pos.x, pos.y);
    ttSetFinger(pos.x, pos.y, "tap");
  } else if (step === 3) {
    TT.dir0 = el.dir;
    ttSetBubble("向任意方向轻滑即可改变元件朝向。", pos.x, pos.y);
    ttSetFinger(pos.x, pos.y, "swipe");
  } else if (step === 4) {
    ttSetBubble("长按元件即可删除。", pos.x, pos.y);
    ttSetFinger(pos.x, pos.y, "press");
  }
  TT.timer = setInterval(ttTick, 150);
}

// 每 150ms 看一眼场景有没有走到下一步：放好了就进点亮，点亮了就进划动，划动了就进长按，删掉了就结束
function ttTick() {
  if (!TT.open) return;
  if (TT.step === 1) {
    // 找一个进入教程后新出现的光源
    for (let i = 0; i < S.elements.length; i++) {
      const el = S.elements[i];
      if (el.typeId === "light" && TT.knownIds[el.id] !== true && !el.deleting) {
        TT.targetId = el.id;
        ttEnterStep(2);
        return;
      }
    }
    return;
  }
  const el = ttTarget();
  if (el === null) {
    ttEnterStep(1);
    return;
  }
  const pos = ttScreenOf(el);
  ttSetBubblePosition(pos.x, pos.y);   // 用户中途平移了画面，气泡与圆圈跟着目标走
  ttSetFingerPosition(pos.x, pos.y);
  if (TT.step === 2) {
    if (el.on === true) ttEnterStep(3);
  } else if (TT.step === 3) {
    if (el.dir !== TT.dir0) ttEnterStep(4);
  } else if (TT.step === 4) {
    if (el.deleting === true || el.gone === true) ttFinish();
  }
}

// 按内部编号找教程那盏光源；找不到说明已经被删掉或场景被替换了
function ttTarget() {
  if (TT.targetId < 0) return null;
  for (let i = 0; i < S.elements.length; i++) {
    if (S.elements[i].id === TT.targetId) return S.elements[i];
  }
  return null;
}

// 元件中心在屏幕上的位置：气泡与透明圆都贴在这里
function ttScreenOf(el) {
  return { x: worldToScreenX(el.wx), y: worldToScreenY(el.wy) };
}

/* ========== 手势图示 ========== */

// 建一层不接收触摸的覆盖层，里面只放气泡和透明圆，手指操作仍然落到画布上
function ttBuildLayer() {
  const layer = document.createElement("div");
  layer.className = "tt-layer";
  const bubble = document.createElement("div");
  bubble.className = "tt-bubble";
  const bubbleText = document.createElement("span");
  bubbleText.className = "tt-bubble-text";
  // 跳过按钮只给第一步用：后面几步已经在动手了，再摆按钮反而打断
  const skip = document.createElement("button");
  skip.type = "button";
  skip.className = "tt-skip";
  skip.textContent = "跳过教程";
  skip.style.display = "none";
  skip.addEventListener("click", ttSkip);
  bubble.appendChild(bubbleText);
  bubble.appendChild(skip);
  const finger = document.createElement("div");
  finger.className = "tt-finger";
  layer.appendChild(bubble);
  layer.appendChild(finger);
  document.body.appendChild(layer);
  TT.layer = layer;
  TT.bubble = bubble;
  TT.bubbleText = bubbleText;
  TT.skipBtn = skip;
  TT.finger = finger;
}

// 跳过教程：撤掉图示、记住看过了，并把工具还原，不再拦着用户自己操作
function ttSkip() {
  if (!TT.open) return;
  ttCleanup();
  ttMarkSeen();
}

// 设置气泡文字并把气泡摆到目标上方，尾巴朝下指着目标
function ttSetBubble(text, x, y) {
  TT.bubbleText.textContent = text;
  TT.skipBtn.style.display = TT.step === 1 ? "inline-block" : "none";
  ttSetBubblePosition(x, y);
}

// 只挪气泡不换字：每一步轮询时调用，画面平移气泡也能跟着走
function ttSetBubblePosition(x, y) {
  TT.bubble.style.left = x + "px";
  TT.bubble.style.top = (y - 44) + "px";
}

// 换手势动画类并放到目标位置；tap 轻点、swipe 横划、press 长按，三种动画各自循环
function ttSetFinger(x, y, kind) {
  TT.finger.className = "tt-finger tt-finger-" + kind;
  ttSetFingerPosition(x, y);
}

function ttSetFingerPosition(x, y) {
  TT.finger.style.left = x + "px";
  TT.finger.style.top = y + "px";
}

/* ========== 收尾 ========== */

// 教程完成：撤掉图示层，把工具还原成进入前的选择，提示一句就结束
function ttFinish() {
  ttCleanup();
  ttMarkSeen();
  showToast("教程完成，开始你的电路吧");
}

// 统一清理：停轮询、删覆盖层、还原选中的槽
function ttCleanup() {
  ttClearWatch();
  if (TT.layer !== null) {
    TT.layer.remove();
    TT.layer = null;
    TT.finger = null;
    TT.bubble = null;
    TT.bubbleText = null;
    TT.skipBtn = null;
  }
  if (TT.savedSlot >= 0 && TT.savedSlot !== S.slotSelectedIndex) setSelectedSlot(TT.savedSlot);
  TT.savedSlot = -1;
  TT.open = false;
  TT.step = 0;
  TT.targetId = -1;
  TT.knownIds = null;
}

function ttClearWatch() {
  if (TT.timer !== 0) {
    clearInterval(TT.timer);
    TT.timer = 0;
  }
}

// 记住「看过了」：完成与主动取消都算，避免每次打开都拦一次
function ttMarkSeen() {
  try { localStorage.setItem(TT_KEY, "1"); } catch (err) { /* 存不下就下次再讲一遍 */ }
}
