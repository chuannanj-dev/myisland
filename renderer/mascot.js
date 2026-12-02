// 猫耳团子 —— 粉色猫耳团子宠物（SVG 程序化绘制）
// 心情：idle 元气 / happy 开心 / focus 专注 / sweat 冒汗 / question 好奇 / sleep 打盹

let UID = 0;

const MOOD_COPY = {
  idle: '团子今天也很元气哦',
  happy: '团子开心得转圈圈！',
  focus: '团子在陪你专注，加油～',
  sweat: '快结束了，团子替你冒汗！',
  question: '团子好奇：你在看什么？',
  sleep: '团子打了个盹…zzz',
  sad: '团子也有点难过…抱抱它吧',
};

export class Mascot {
  constructor(container, { size = 118 } = {}) {
    this.container = container;
    this.uid = ++UID;
    this.mood = 'idle';
    // 瞳孔偏移（弹簧）
    this.px = 0; this.py = 0; this.pvx = 0; this.pvy = 0;
    this.svg = null;
    this._build();
    this._blinkTimer = null;
    this._startBlink();
  }

  _build() {
    const u = this.uid;
    const svg = `
<svg viewBox="0 0 120 120" class="mascot" data-mood="idle" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="mbody${u}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffd9e4"/>
      <stop offset="1" stop-color="#ff9fbb"/>
    </linearGradient>
    <linearGradient id="mear${u}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffc4d5"/>
      <stop offset="1" stop-color="#ff87ab"/>
    </linearGradient>
  </defs>

  <!-- 耳朵 -->
  <path class="m-ear" d="M29 40 L17 6 L49 24 Z" fill="url(#mear${u})" stroke="#e0577f" stroke-width="2" stroke-linejoin="round"/>
  <path class="m-ear" d="M91 40 L103 6 L71 24 Z" fill="url(#mear${u})" stroke="#e0577f" stroke-width="2" stroke-linejoin="round"/>
  <path class="m-ear-in" d="M31.5 35 L24 14 L44 26 Z" fill="#ff7fa6"/>
  <path class="m-ear-in" d="M88.5 35 L96 14 L76 26 Z" fill="#ff7fa6"/>

  <!-- 身体 -->
  <path class="m-body" d="M60 32 C 88 32 97 52 97 71 C 97 90 82 100 60 100 C 38 100 23 90 23 71 C 23 52 32 32 60 32 Z"
        fill="url(#mbody${u})" stroke="#e0577f" stroke-width="2.5"/>

  <!-- 腮红 -->
  <ellipse class="m-blush" cx="35" cy="76" rx="7" ry="4.2" fill="#ff6f9c" opacity=".55"/>
  <ellipse class="m-blush" cx="85" cy="76" rx="7" ry="4.2" fill="#ff6f9c" opacity=".55"/>

  <!-- 正常眼睛 + 瞳孔（可跟随鼠标） -->
  <g class="m-eyes">
    <ellipse class="m-eye" cx="45" cy="64" rx="7.5" ry="9.5" fill="#fff" stroke="#3a2a30" stroke-width="1.6"/>
    <ellipse class="m-eye" cx="75" cy="64" rx="7.5" ry="9.5" fill="#fff" stroke="#3a2a30" stroke-width="1.6"/>
    <g class="m-pupils">
      <circle class="m-pupil" cx="45" cy="66" r="4.4" fill="#3a2a30"/>
      <circle class="m-pupil" cx="75" cy="66" r="4.4" fill="#3a2a30"/>
    </g>
    <circle class="m-glint" cx="47" cy="63" r="1.7" fill="#fff"/>
    <circle class="m-glint" cx="77" cy="63" r="1.7" fill="#fff"/>
  </g>

  <!-- 默认小嘴 -->
  <path class="m-mouth" d="M52 76 Q60 82 68 76" fill="none" stroke="#3a2a30" stroke-width="2.4" stroke-linecap="round"/>

  <!-- 开心：^^ 眼 + 大嘴 -->
  <g class="m-mood m-mood-happy">
    <path d="M37 62 Q45 53 53 62" fill="none" stroke="#3a2a30" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M67 62 Q75 53 83 62" fill="none" stroke="#3a2a30" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M48 74 Q60 90 72 74 Q60 80 48 74 Z" fill="#3a2a30"/>
    <path d="M50 76 Q60 84 70 76" fill="none" stroke="#ff8fae" stroke-width="2"/>
  </g>

  <!-- 专注：皱眉 + 横嘴 -->
  <g class="m-mood m-mood-focus">
    <path d="M38 50 L52 55" stroke="#3a2a30" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M82 50 L68 55" stroke="#3a2a30" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M52 79 L68 79" stroke="#3a2a30" stroke-width="2.4" stroke-linecap="round"/>
  </g>

  <!-- 冒汗：汗滴 + 八字眉 -->
  <g class="m-mood m-mood-sweat">
    <path d="M88 40 q3 7 0 10 q-3 -3 0 -10" fill="#7fd0ff" stroke="#4aa8e8" stroke-width="1"/>
    <path d="M37 52 L52 56" stroke="#3a2a30" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M83 52 L68 56" stroke="#3a2a30" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M55 80 Q60 76 65 80" fill="none" stroke="#3a2a30" stroke-width="2.2" stroke-linecap="round"/>
  </g>

  <!-- 好奇：问号气泡 -->
  <g class="m-mood m-mood-question">
    <circle cx="94" cy="24" r="11" fill="#fff" stroke="#3a2a30" stroke-width="1.6"/>
    <text x="94" y="29.5" text-anchor="middle" font-size="14" font-weight="700" fill="#3a2a30">?</text>
  </g>

  <!-- 打盹：闭眼线 -->
  <g class="m-mood m-mood-sleep">
    <path d="M38 64 Q45 70 52 64" fill="none" stroke="#3a2a30" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M68 64 Q75 70 82 64" fill="none" stroke="#3a2a30" stroke-width="2.4" stroke-linecap="round"/>
  </g>

  <!-- 难过：八字眉下垂 + 撇嘴 + 泪滴 -->
  <g class="m-mood m-mood-sad">
    <path d="M38 56 L52 51" stroke="#3a2a30" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M82 56 L68 51" stroke="#3a2a30" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M52 82 Q60 76 68 82" fill="none" stroke="#3a2a30" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M88 62 q3 7 0 10 q-3 -3 0 -10" fill="#7fd0ff" stroke="#4aa8e8" stroke-width="1"/>
  </g>

  <style>
    .mascot .m-mood { display: none; }
    .mascot[data-mood="happy"] .m-mood-happy { display: block; }
    .mascot[data-mood="focus"] .m-mood-focus { display: block; }
    .mascot[data-mood="sweat"] .m-mood-sweat { display: block; }
    .mascot[data-mood="question"] .m-mood-question { display: block; }
    .mascot[data-mood="sleep"] .m-mood-sleep { display: block; }
    .mascot[data-mood="sad"] .m-mood-sad { display: block; }
    .mascot[data-mood="happy"] .m-eyes, .mascot[data-mood="sleep"] .m-eyes { display: none; }
    .mascot[data-mood="happy"] .m-mouth, .mascot[data-mood="focus"] .m-mouth,
    .mascot[data-mood="sweat"] .m-mouth, .mascot[data-mood="sad"] .m-mouth { display: none; }
    .mascot .m-body, .mascot .m-ear { transition: transform .25s ease; }
    .mascot[data-mood="happy"] .m-body { transform: translateY(-1px); }
    .mascot[data-mood="question"] .m-body { transform: rotate(-6deg) translateY(1px); }
    .mascot.blink .m-eyes { transform: scaleY(0.12); }
    .mascot .m-eyes { transform-origin: 60px 64px; transition: transform .08s; }
    .mascot .m-pupils { transition: transform .12s ease-out; }
  </style>
</svg>`;
    this.container.innerHTML = svg;
    this.svg = this.container.querySelector('svg');
  }

  setMood(mood) {
    if (!MOOD_COPY[mood]) mood = 'idle';
    this.mood = mood;
    if (this.svg) this.svg.dataset.mood = mood;
  }

  get moodCopy() {
    return MOOD_COPY[this.mood] || MOOD_COPY.idle;
  }

  // 瞳孔跟随：传入窗口坐标，内部换算
  lookAt(clientX, clientY) {
    const rect = this.container.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy) || 1;
    const maxOff = Math.min(4.5, rect.width / 26);
    const scale = Math.min(1, dist / 180);
    const tx = (dx / dist) * maxOff * scale;
    const ty = (dy / dist) * maxOff * scale;
    // 弹簧逼近
    const k = 18, c = 8;
    this.pvx += (tx - this.px) * k * 0.016 - this.pvx * c * 0.016;
    this.pvy += (ty - this.py) * k * 0.016 - this.pvy * c * 0.016;
    this.px += this.pvx * 0.016;
    this.py += this.pvy * 0.016;
    const pupils = this.svg && this.svg.querySelector('.m-pupils');
    if (pupils) pupils.setAttribute('transform', `translate(${this.px.toFixed(2)} ${this.py.toFixed(2)})`);
  }

  _startBlink() {
    const loop = () => {
      if (!this.svg) return;
      if (this.mood !== 'sleep' && this.mood !== 'happy') {
        this.svg.classList.add('blink');
        setTimeout(() => this.svg && this.svg.classList.remove('blink'), 140);
      }
      this._blinkTimer = setTimeout(loop, 2600 + Math.random() * 3800);
    };
    this._blinkTimer = setTimeout(loop, 2200);
  }

  destroy() {
    clearTimeout(this._blinkTimer);
  }
}

export { MOOD_COPY };
