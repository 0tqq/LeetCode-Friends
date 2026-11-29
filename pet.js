// V1.7.3: Distinct Bots, Full Customization, Companion Stats Tab & Quiet Mode Controls
(() => {
  if (window.__lcfPet) return;

  const STORAGE_KEY = "lcfPetStateV173";
  const SEEN_SOLVED_KEY = "lcfPetSeenSolvedV172";
  const LAST_SESSION_KEY = "lcfPetSessionV172";
  const HISTORY_KEY = "lcfPetSolveHistoryV173";

  const PETS = {
    robot: {
      id: "robot",
      name: "Bleep",
      role: "Robot",
      tagline: "Boxy retro-tech bot with antenna, LED visor & chest console.",
      defaultColor: "#6366f1",
      defaultAccent: "#a5f3fc",
    },
    cat: {
      id: "cat",
      name: "Miso",
      role: "Cat",
      tagline: "Pointy-eared kitty with whiskers, tail & cozy terminal eyes.",
      defaultColor: "#f59e0b",
      defaultAccent: "#fef3c7",
    },
    ghost: {
      id: "ghost",
      name: "Boo",
      role: "Ghost",
      tagline: "Scalloped floating wisp with rosy cheeks & spectral glow.",
      defaultColor: "#c4b5fd",
      defaultAccent: "#f5f3ff",
    },
    alien: {
      id: "alien",
      name: "Zorp",
      role: "Alien",
      tagline: "Dual-antenna saucer buddy with big oval visor & cosmos aura.",
      defaultColor: "#10b981",
      defaultAccent: "#d1fae5",
    },
    penguin: {
      id: "penguin",
      name: "Pip",
      role: "Penguin",
      tagline: "Plump tundra waddler with belly patch, beak & flippers.",
      defaultColor: "#2563eb",
      defaultAccent: "#fde68a",
    },
    slime: {
      id: "slime",
      name: "Gloop",
      role: "Slime",
      tagline: "Squishy dome blob with glossy drip & springy bounce.",
      defaultColor: "#ec4899",
      defaultAccent: "#fce7f3",
    },
  };

  const DEFAULT_CONFIG = {
    species: "robot",
    pos: null, // { left, top }
    color: "#6366f1",
    accent: "#a5f3fc",
    accessory: "none", // none | beanie | cap | glasses | headphones
    size: "medium", // small | medium | large
    expression: "terminal", // terminal | happy | focused | wink
    personality: "cheerful", // cheerful | calm | hyped
    favAnimations: {
      greeting: "random", // random | bob | look | jump
      accept: "random", // random | jump | dance | spin
      reject: "random", // random | sad | fall | shake
      idle: "random", // random | bob | look | sleep
    },
    quietMode: false,
    petEnabled: true,
    toggles: {
      greetings: true,
      sounds: false,
      celebrations: true,
      rejections: true,
      idle: true,
      contextMessages: true,
    },
  };

  const SIZES = {
    small: { box: 60, pet: 54 },
    medium: { box: 74, pet: 68 },
    large: { box: 90, pet: 82 },
  };

  function pickRandom(list, lastText) {
    if (!Array.isArray(list) || !list.length) return "";
    if (list.length === 1) return list[0];
    const filtered = list.filter((m) => m !== lastText);
    const pool = filtered.length ? filtered : list;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function styleMsg(msg, personality) {
    if (personality === "calm") return msg.replace(/!/g, ".");
    if (personality === "hyped") return msg.endsWith("!") ? msg + " Let's go!" : msg + "!";
    return msg;
  }

  const MESSAGES = {
    greetingNewProblem: [
      "Fresh problem loaded. Sketch the approach before coding.",
      "New problem in view — check edge cases early.",
      "Ready when you are. Clean logic first!",
    ],
    greetingReturn: [
      "Welcome back! Ready to tackle a few more problems?",
      "Glad you're back — let's build steady momentum.",
      "Session resumed. Trace examples carefully.",
    ],
    greetingChallenge: [
      "Challenge problem spotted — read constraints closely.",
      "Challenge mode active — keep your solution crisp.",
    ],
    hardProblem: [
      "Hard problem ahead — break it into smaller steps.",
      "Tough Hard problem — test small inputs first.",
    ],
    milestone: [
      "Consistency milestone reached — keep up the habit!",
      "Another solved milestone logged — steady progress.",
    ],
    accepted: [
      "Accepted! Clean pass across the test suite.",
      "Accepted! Nice work getting that through.",
      "Accepted! Smooth run with no errors.",
    ],
    acceptedHard: [
      "Hard problem Accepted! Strong problem-solving run.",
      "Hard Accepted! That took real persistence.",
    ],
    rejected: [
      "Not accepted yet — inspect the failing edge case.",
      "Close — check bounds, types, or null cases and retry.",
      "Rejected this time — every failed run narrows the bug.",
    ],
  };

  function playTone(kind, enabled) {
    if (!enabled) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      if (kind === "accept") {
        osc.type = "triangle";
        osc.frequency.setValueAtTime(523.25, ctx.currentTime);
        osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.09);
        osc.frequency.setValueAtTime(783.99, ctx.currentTime + 0.18);
      } else if (kind === "reject") {
        osc.type = "sine";
        osc.frequency.setValueAtTime(310, ctx.currentTime);
        osc.frequency.linearRampToValueAtTime(220, ctx.currentTime + 0.22);
      } else {
        osc.type = "sine";
        osc.frequency.setValueAtTime(440, ctx.currentTime);
      }
      gain.gain.setValueAtTime(0.05, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.28);
      osc.start();
      osc.stop(ctx.currentTime + 0.29);
      setTimeout(() => ctx.close().catch(() => {}), 350);
    } catch (_) {}
  }

  function renderAccessorySvg(acc, color, accent) {
    if (acc === "beanie") {
      return `
        <g class="lcf-pet-acc">
          <path d="M17 17 C17 8, 41 8, 41 17 Z" fill="${accent}" opacity="0.92"/>
          <circle cx="29" cy="7.5" r="3" fill="${accent}"/>
        </g>`;
    }
    if (acc === "cap") {
      return `
        <g class="lcf-pet-acc">
          <path d="M18 16 A11 8 0 0 1 40 16 Z" fill="#1e293b"/>
          <rect x="26" y="14.5" width="18" height="3" rx="1.5" fill="#1e293b"/>
        </g>`;
    }
    if (acc === "glasses") {
      return `
        <g class="lcf-pet-acc" fill="none" stroke="${accent}" stroke-width="1.8">
          <rect x="17.5" y="23" width="9.5" height="7.5" rx="2"/>
          <rect x="31" y="23" width="9.5" height="7.5" rx="2"/>
          <line x1="27" y1="26.5" x2="31" y2="26.5"/>
        </g>`;
    }
    if (acc === "headphones") {
      return `
        <g class="lcf-pet-acc">
          <path d="M12 30 C12 13, 46 13, 46 30" fill="none" stroke="${accent}" stroke-width="2.4" stroke-linecap="round"/>
          <rect x="9.5" y="25" width="5" height="11" rx="2.5" fill="${color}"/>
          <rect x="43.5" y="25" width="5" height="11" rx="2.5" fill="${color}"/>
        </g>`;
    }
    return "";
  }

  function renderFaceSvg(species, expression, accent) {
    // Open eyes/expression inside face-group
    let openFace = "";
    if (expression === "happy") {
      openFace = `
        <path d="M19.5 28.5 Q22.5 25 25.5 28.5" fill="none" stroke="${accent}" stroke-width="2.3" stroke-linecap="round"/>
        <path d="M32.5 28.5 Q35.5 25 38.5 28.5" fill="none" stroke="${accent}" stroke-width="2.3" stroke-linecap="round"/>
        <path d="M25.5 32.5 Q29 35.5 32.5 32.5" fill="none" stroke="${accent}" stroke-width="2" stroke-linecap="round"/>`;
    } else if (expression === "focused") {
      openFace = `
        <line x1="19.5" y1="24.5" x2="25.5" y2="26.5" stroke="${accent}" stroke-width="2" stroke-linecap="round"/>
        <line x1="38.5" y1="24.5" x2="32.5" y2="26.5" stroke="${accent}" stroke-width="2" stroke-linecap="round"/>
        <circle cx="22.5" cy="29" r="2.2" fill="${accent}"/>
        <circle cx="35.5" cy="29" r="2.2" fill="${accent}"/>`;
    } else if (expression === "wink") {
      openFace = `
        <polyline points="20,25.5 24,28.5 20,31.5" fill="none" stroke="${accent}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M32 28.5 Q35 26 38 28.5" fill="none" stroke="${accent}" stroke-width="2.3" stroke-linecap="round"/>`;
    } else {
      // terminal default
      openFace = species === "penguin"
        ? `<circle cx="22.5" cy="27" r="2.6" fill="${accent}"/>
           <circle cx="35.5" cy="27" r="2.6" fill="${accent}"/>
           <polygon points="29,29 26.5,32.5 31.5,32.5" fill="#fb923c"/>`
        : `<polyline points="20.5,25 24.8,28.5 20.5,32" fill="none" stroke="${accent}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>
           <line x1="29.5" y1="32" x2="37" y2="32" stroke="${accent}" stroke-width="2.3" stroke-linecap="round"/>`;
    }

    return `
      <g class="lcf-pet-face-group">
        <g class="lcf-pet-eye-open">${openFace}</g>
        <g class="lcf-pet-eye-closed">
          <path d="M20 28.5 Q22.5 30.8 25 28.5" fill="none" stroke="${accent}" stroke-width="2" stroke-linecap="round"/>
          <path d="M33 28.5 Q35.5 30.8 38 28.5" fill="none" stroke="${accent}" stroke-width="2" stroke-linecap="round"/>
        </g>
      </g>`;
  }

  // Distinct body silhouettes for all 6 companions (no outer outlines)
  function renderPetSvg(species, cfg) {
    const color = cfg.color || PETS[species]?.defaultColor || "#6366f1";
    const accent = cfg.accent || PETS[species]?.defaultAccent || "#a5f3fc";
    const zzz = `<text class="lcf-pet-zzz" x="44" y="12">z</text>`;
    const face = renderFaceSvg(species, cfg.expression, accent);
    const acc = renderAccessorySvg(cfg.accessory, color, accent);

    let bodySvg = "";
    switch (species) {
      case "cat":
        bodySvg = `
          <!-- Cat: pointed ears, rounded kitty head, whiskers & curled tail -->
          <path d="M14 22 L12 8 L24 16 Z" fill="${color}"/>
          <path d="M44 22 L46 8 L34 16 Z" fill="${color}"/>
          <path d="M43 39 C51 39, 53 31, 48 28" fill="none" stroke="${color}" stroke-width="4" stroke-linecap="round"/>
          <ellipse cx="29" cy="29" rx="16.5" ry="13.5" fill="${color}"/>
          <ellipse cx="29" cy="21" rx="14" ry="11.5" fill="${color}"/>
          <rect x="21" y="41" width="6" height="9" rx="3" fill="${color}"/>
          <rect x="31" y="41" width="6" height="9" rx="3" fill="${color}"/>
          <rect x="16.5" y="21.5" width="25" height="15" rx="6" fill="#1e1b4b" opacity="0.88"/>
          ${face}
          <line x1="9" y1="29" x2="15" y2="30" stroke="${accent}" stroke-width="1.4" stroke-linecap="round" opacity="0.8"/>
          <line x1="9" y1="33" x2="15" y2="32.5" stroke="${accent}" stroke-width="1.4" stroke-linecap="round" opacity="0.8"/>
          <line x1="43" y1="30" x2="49" y2="29" stroke="${accent}" stroke-width="1.4" stroke-linecap="round" opacity="0.8"/>
          <line x1="43" y1="32.5" x2="49" y2="33" stroke="${accent}" stroke-width="1.4" stroke-linecap="round" opacity="0.8"/>`;
        break;

      case "ghost":
        bodySvg = `
          <!-- Ghost: scalloped spectral tail & soft cheek blush -->
          <path d="M14 45 V25 A15 15 0 0 1 44 25 V45 L39 41.5 L34 45 L29 41.5 L24 45 L19 41.5 Z" fill="${color}"/>
          <circle cx="19.5" cy="34.5" r="2.7" fill="${accent}" opacity="0.65"/>
          <circle cx="38.5" cy="34.5" r="2.7" fill="${accent}" opacity="0.65"/>
          <rect x="17.5" y="21" width="23" height="14" rx="6" fill="#1e1b4b" opacity="0.86"/>
          ${face}`;
        break;

      case "alien":
        bodySvg = `
          <!-- Alien: twin antennas + wide cosmic dome -->
          <line x1="22" y1="15" x2="17" y2="6" stroke="${accent}" stroke-width="2" stroke-linecap="round"/>
          <circle cx="17" cy="5.5" r="3" fill="${accent}"/>
          <line x1="36" y1="15" x2="41" y2="6" stroke="${accent}" stroke-width="2" stroke-linecap="round"/>
          <circle cx="41" cy="5.5" r="3" fill="${accent}"/>
          <ellipse cx="29" cy="28" rx="18" ry="14" fill="${color}"/>
          <rect x="22" y="40.5" width="5.5" height="9" rx="2.7" fill="${color}"/>
          <rect x="30.5" y="40.5" width="5.5" height="9" rx="2.7" fill="${color}"/>
          <rect x="16.5" y="21" width="25" height="14.5" rx="7" fill="#064e3b" opacity="0.9"/>
          ${face}`;
        break;

      case "penguin":
        bodySvg = `
          <!-- Penguin: chubby oval body, light belly patch, side flippers & orange feet -->
          <ellipse cx="29" cy="30" rx="15" ry="17" fill="${color}"/>
          <ellipse cx="29" cy="34.5" rx="10" ry="11" fill="${accent}" opacity="0.92"/>
          <ellipse cx="12.5" cy="31" rx="3.5" ry="7.5" transform="rotate(14 12.5 31)" fill="${color}"/>
          <ellipse cx="45.5" cy="31" rx="3.5" ry="7.5" transform="rotate(-14 45.5 31)" fill="${color}"/>
          <ellipse cx="23" cy="47.5" rx="4.5" ry="2.2" fill="#fb923c"/>
          <ellipse cx="35" cy="47.5" rx="4.5" ry="2.2" fill="#fb923c"/>
          <rect x="18" y="20.5" width="22" height="13.5" rx="6" fill="#0f172a" opacity="0.88"/>
          ${face}`;
        break;

      case "slime":
        bodySvg = `
          <!-- Slime: wide squishy puddle-dome with glossy highlight -->
          <path d="M10 40 C10 22, 18.5 15, 29 15 C39.5 15, 48 22, 48 40 C48 45, 42 46.5, 29 46.5 C16 46.5, 10 45, 10 40 Z" fill="${color}"/>
          <ellipse cx="20.5" cy="21" rx="4.5" ry="2.1" transform="rotate(-22 20.5 21)" fill="${accent}" opacity="0.75"/>
          <rect x="17.5" y="22.5" width="23" height="14" rx="6.5" fill="#1f1235" opacity="0.86"/>
          ${face}`;
        break;

      case "robot":
      default:
        bodySvg = `
          <!-- Robot: single center antenna, squared chassis, visor & chest console -->
          <line x1="29" y1="14" x2="29" y2="6.5" stroke="${accent}" stroke-width="2.2" stroke-linecap="round"/>
          <circle cx="29" cy="6" r="3" fill="${accent}"/>
          <rect x="14.5" y="14.5" width="29" height="26.5" rx="7" fill="${color}"/>
          <rect x="11" y="24" width="3.5" height="9" rx="1.5" fill="${accent}" opacity="0.85"/>
          <rect x="43.5" y="24" width="3.5" height="9" rx="1.5" fill="${accent}" opacity="0.85"/>
          <rect x="21" y="41" width="6" height="9" rx="2.5" fill="${color}"/>
          <rect x="31" y="41" width="6" height="9" rx="2.5" fill="${color}"/>
          <rect x="17.5" y="19" width="23" height="15" rx="5" fill="#0f172a" opacity="0.92"/>
          ${face}
          <rect x="23" y="36.2" width="12" height="3.2" rx="1.5" fill="#0f172a" opacity="0.75"/>
          <circle cx="26.5" cy="37.8" r="1" fill="${accent}"/>
          <circle cx="31.5" cy="37.8" r="1" fill="${accent}"/>`;
        break;
    }

    return `
      <svg class="lcf-pet-svg" viewBox="0 0 58 58" aria-hidden="true">
        ${bodySvg}
        ${acc}
        ${zzz}
      </svg>`;
  }

  function renderBurstFx(kind) {
    if (kind === "confetti") {
      return `
        <svg class="lcf-pet-fx" viewBox="0 0 84 84" aria-hidden="true">
          <circle cx="14" cy="20" r="3" fill="#34d399"/>
          <rect x="66" y="14" width="6" height="4" rx="1" transform="rotate(25 69 16)" fill="#fbbf24"/>
          <circle cx="72" cy="54" r="3.2" fill="#60a5fa"/>
          <rect x="11" y="56" width="6" height="4" rx="1" transform="rotate(-20 14 58)" fill="#f472b6"/>
          <polygon points="42,6 44,11 49,11 45,14 46.5,19 42,16 37.5,19 39,14 35,11 40,11" fill="#fde047"/>
        </svg>`;
    }
    return `
      <svg class="lcf-pet-fx" viewBox="0 0 84 84" aria-hidden="true">
        <circle cx="18" cy="28" r="2.6" fill="#fda4af"/>
        <circle cx="66" cy="26" r="2.6" fill="#fda4af"/>
      </svg>`;
  }

  function localDayKey(ts = Date.now()) {
    const d = new Date(ts);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function computeStreak(dayKeys) {
    const set = new Set(dayKeys || []);
    if (!set.size) return 0;
    const now = Date.now();
    const todayKey = localDayKey(now);
    const yesterdayKey = localDayKey(now - 864e5);
    let cursor = set.has(todayKey) ? now : set.has(yesterdayKey) ? now - 864e5 : 0;
    if (!cursor) return 0;
    let streak = 0;
    while (set.has(localDayKey(cursor))) {
      streak++;
      cursor -= 864e5;
    }
    return streak;
  }

  function clampPosition(left, top, rootEl, boxSize) {
    const w = boxSize || rootEl.getBoundingClientRect().width || 74;
    const h = boxSize || rootEl.getBoundingClientRect().height || 74;
    const pad = 12;
    const maxLeft = Math.max(pad, window.innerWidth - w - pad);
    const maxTop = Math.max(pad, window.innerHeight - h - pad);
    return {
      left: Math.round(Math.min(Math.max(pad, left), maxLeft)),
      top: Math.round(Math.min(Math.max(pad, top), maxTop)),
    };
  }

  function attach(root, panel) {
    if (!root || !panel) return null;

    const toggleBtn = root.querySelector("#lcf-toggle");
    if (!toggleBtn) return null;

    let countEl = toggleBtn.querySelector("#lcf-count");
    if (!countEl) {
      countEl = document.createElement("span");
      countEl.id = "lcf-count";
      countEl.textContent = "…";
    }
    countEl.classList.add("lcf-pet-badge");

    let bubbleEl = root.querySelector("#lcf-pet-bubble");
    if (!bubbleEl) {
      bubbleEl = document.createElement("div");
      bubbleEl.id = "lcf-pet-bubble";
      bubbleEl.hidden = true;
      root.insertBefore(bubbleEl, toggleBtn);
    }

    toggleBtn.classList.add("lcf-pet-btn");
    toggleBtn.innerHTML = `<span class="lcf-pet-stage lcf-idle-bob" id="lcf-pet-stage"></span>`;
    toggleBtn.appendChild(countEl);
    const stageEl = toggleBtn.querySelector("#lcf-pet-stage");

    // Add 4th tab "Companion" to #lcf-tabs and its panel inside #lcf-panel
    const tabsEl = panel.querySelector("#lcf-tabs");
    const footEl = panel.querySelector("#lcf-foot");
    let tabCompanion = panel.querySelector("#lcf-tab-companion");
    if (tabsEl && !tabCompanion) {
      tabCompanion = document.createElement("button");
      tabCompanion.className = "lcf-tab";
      tabCompanion.id = "lcf-tab-companion";
      tabCompanion.type = "button";
      tabCompanion.textContent = "Companion";
      tabsEl.appendChild(tabCompanion);
    }

    let compPanel = panel.querySelector("#lcf-pet-tab-panel");
    if (!compPanel) {
      compPanel = document.createElement("div");
      compPanel.id = "lcf-pet-tab-panel";
      compPanel.hidden = true;
      compPanel.innerHTML = `
        <div class="lcf-pet-card">
          <div class="lcf-pet-card-title">
            <span id="lcf-comp-heading">Bleep · Robot</span>
            <span id="lcf-comp-mode-badge" class="lcf-meta">Active</span>
          </div>
          <div class="lcf-pet-stats-grid">
            <div class="lcf-pet-stat">
              <span class="lcf-pet-stat-val" id="lcf-stat-today">0</span>
              <span class="lcf-pet-stat-lbl">Solved today</span>
            </div>
            <div class="lcf-pet-stat">
              <span class="lcf-pet-stat-val" id="lcf-stat-streak">0d</span>
              <span class="lcf-pet-stat-lbl">Coding streak</span>
            </div>
          </div>
          <div class="lcf-pet-subline" id="lcf-stat-last-sub">Latest submission: none yet</div>
          <div class="lcf-pet-subline" id="lcf-stat-achievements">Recent milestones: none yet</div>
        </div>

        <div class="lcf-pet-card">
          <div class="lcf-pet-card-title">Customize Companion</div>
          <div class="lcf-pet-form-grid">
            <label class="lcf-pet-field">Character
              <select id="lcf-cfg-species">
                <option value="robot">Robot (Bleep)</option>
                <option value="cat">Cat (Miso)</option>
                <option value="ghost">Ghost (Boo)</option>
                <option value="alien">Alien (Zorp)</option>
                <option value="penguin">Penguin (Pip)</option>
                <option value="slime">Slime (Gloop)</option>
              </select>
            </label>
            <label class="lcf-pet-field">Size
              <select id="lcf-cfg-size">
                <option value="small">Small</option>
                <option value="medium">Medium</option>
                <option value="large">Large</option>
              </select>
            </label>
            <label class="lcf-pet-field">Accessory
              <select id="lcf-cfg-accessory">
                <option value="none">None</option>
                <option value="beanie">Beanie</option>
                <option value="cap">Cap</option>
                <option value="glasses">Glasses</option>
                <option value="headphones">Headphones</option>
              </select>
            </label>
            <label class="lcf-pet-field">Expression
              <select id="lcf-cfg-expression">
                <option value="terminal">Terminal (&gt;_)</option>
                <option value="happy">Happy</option>
                <option value="focused">Focused</option>
                <option value="wink">Wink</option>
              </select>
            </label>
            <label class="lcf-pet-field">Personality
              <select id="lcf-cfg-personality">
                <option value="cheerful">Cheerful</option>
                <option value="calm">Calm</option>
                <option value="hyped">Hyped</option>
              </select>
            </label>
            <label class="lcf-pet-field">Primary Color
              <input type="color" id="lcf-cfg-color" value="#6366f1">
            </label>
            <label class="lcf-pet-field">Accent Color
              <input type="color" id="lcf-cfg-accent" value="#a5f3fc">
            </label>
          </div>

          <div class="lcf-pet-form-grid" style="margin-top:8px;">
            <label class="lcf-pet-field">Greeting Anim
              <select id="lcf-fav-greeting">
                <option value="random">Random</option>
                <option value="bob">Bob</option>
                <option value="look">Look Around</option>
                <option value="jump">Jump</option>
              </select>
            </label>
            <label class="lcf-pet-field">Accepted Anim
              <select id="lcf-fav-accept">
                <option value="random">Random</option>
                <option value="jump">Jump</option>
                <option value="dance">Dance</option>
                <option value="spin">Spin</option>
              </select>
            </label>
            <label class="lcf-pet-field">Rejected Anim
              <select id="lcf-fav-reject">
                <option value="random">Random</option>
                <option value="sad">Sad</option>
                <option value="fall">Fall Down</option>
                <option value="shake">Shake Head</option>
              </select>
            </label>
            <label class="lcf-pet-field">Idle Anim
              <select id="lcf-fav-idle">
                <option value="random">Random</option>
                <option value="bob">Bob</option>
                <option value="look">Look Around</option>
                <option value="sleep">Sleep</option>
              </select>
            </label>
          </div>

          <div class="lcf-pet-btn-row">
            <button type="button" class="lcf-pet-mini-btn" id="lcf-prev-greet">Preview Greet</button>
            <button type="button" class="lcf-pet-mini-btn" id="lcf-prev-accept">Preview Accept</button>
            <button type="button" class="lcf-pet-mini-btn" id="lcf-prev-reject">Preview Reject</button>
            <button type="button" class="lcf-pet-mini-btn" id="lcf-snap-corner">Snap Corner</button>
          </div>
        </div>

        <div class="lcf-pet-card">
          <div class="lcf-pet-card-title">Controls &amp; Quiet Mode</div>
          <div class="lcf-pet-toggles">
            <label class="lcf-pet-toggle lcf-quiet-master">
              <input type="checkbox" id="lcf-toggle-quiet"> Quiet Mode (Mute pet distractions)
            </label>
            <label class="lcf-pet-toggle"><input type="checkbox" id="lcf-toggle-pet"> Show Virtual Pet</label>
            <label class="lcf-pet-toggle"><input type="checkbox" id="lcf-toggle-greetings"> Greetings</label>
            <label class="lcf-pet-toggle"><input type="checkbox" id="lcf-toggle-sounds"> Sounds</label>
            <label class="lcf-pet-toggle"><input type="checkbox" id="lcf-toggle-celebrations"> Celebrations</label>
            <label class="lcf-pet-toggle"><input type="checkbox" id="lcf-toggle-rejections"> Rejection Anims</label>
            <label class="lcf-pet-toggle"><input type="checkbox" id="lcf-toggle-idle"> Idle Anims</label>
            <label class="lcf-pet-toggle"><input type="checkbox" id="lcf-toggle-context"> Context Messages</label>
          </div>
        </div>`;
      if (footEl) {
        panel.insertBefore(compPanel, footEl);
      } else {
        panel.appendChild(compPanel);
      }
    }

    const cfg = JSON.parse(JSON.stringify(DEFAULT_CONFIG));
    const runtime = {
      idleMode: "awake",
      reactionClass: "",
      lastInteractionAt: Date.now(),
      justDragged: false,
      lastBubbleText: "",
      greetedThisLoad: false,
      lastProblemSlug: null,
      seenSolvedSlugs: new Set(),
      handledSubmissionIds: new Set(),
      todaySolvedSlugs: new Set(),
      todayKey: localDayKey(),
      solveDayKeys: [],
      achievements: [],
      lastSubmission: null,
    };

    let bubbleTimer = null;
    let reactionTimer = null;
    let cornerIndex = 0;

    function applySizeVars() {
      const s = SIZES[cfg.size] || SIZES.medium;
      root.style.setProperty("--lcf-pet-box", `${s.box}px`);
      root.style.setProperty("--lcf-pet-size", `${s.pet}px`);
      root.classList.toggle("lcf-pet-disabled", !cfg.petEnabled);
    }

    function updatePanelOrientation() {
      const rect = root.getBoundingClientRect();
      root.classList.toggle("lcf-panel-down", rect.top < 270);
      root.classList.toggle("lcf-panel-left", rect.left < 290);
    }

    function applyPosition(pos, persist = false) {
      const s = SIZES[cfg.size] || SIZES.medium;
      if (!pos || typeof pos.left !== "number" || typeof pos.top !== "number") {
        root.style.left = "";
        root.style.top = "";
        root.style.right = "16px";
        root.style.bottom = "16px";
        cfg.pos = null;
        updatePanelOrientation();
        if (persist) saveAll();
        return;
      }
      const clamped = clampPosition(pos.left, pos.top, root, s.box);
      root.style.right = "auto";
      root.style.bottom = "auto";
      root.style.left = `${clamped.left}px`;
      root.style.top = `${clamped.top}px`;
      cfg.pos = clamped;
      updatePanelOrientation();
      if (persist) saveAll();
    }

    function snapToNextCorner() {
      const s = SIZES[cfg.size] || SIZES.medium;
      const pad = 16;
      const maxX = Math.max(pad, window.innerWidth - s.box - pad);
      const maxY = Math.max(pad, window.innerHeight - s.box - pad);
      const corners = [
        { left: maxX, top: maxY }, // bottom-right
        { left: pad, top: maxY },  // bottom-left
        { left: pad, top: pad },   // top-left
        { left: maxX, top: pad },  // top-right
      ];
      const pt = corners[cornerIndex % corners.length];
      cornerIndex++;
      applyPosition(pt, true);
    }

    function applyIdleClasses() {
      if (runtime.reactionClass) return;
      const idleAllowed = cfg.petEnabled && !cfg.quietMode && cfg.toggles.idle;
      stageEl.classList.toggle("lcf-idle-bob", idleAllowed && runtime.idleMode === "awake");
      stageEl.classList.toggle("lcf-idle-look", idleAllowed && runtime.idleMode === "looking");
      stageEl.classList.toggle("lcf-idle-sleep", idleAllowed && runtime.idleMode === "sleeping");
    }

    function applyVisuals() {
      const pet = PETS[cfg.species] || PETS.robot;
      cfg.species = pet.id;
      applySizeVars();
      const hadFx = stageEl.querySelector(".lcf-pet-fx");
      stageEl.innerHTML = renderPetSvg(pet.id, cfg);
      if (hadFx) stageEl.appendChild(hadFx);
      toggleBtn.title = `${pet.name} (${pet.role}) — Click to open panel, drag to move`;
      applyIdleClasses();
      renderCompanionTab();
    }

    function showBubble(text, tone = "neutral", durationMs = 4000, bypassQuiet = false) {
      if (!text || !cfg.petEnabled) return;
      if (!bypassQuiet && cfg.quietMode) return;
      runtime.lastBubbleText = text;
      bubbleEl.textContent = text;
      bubbleEl.className = tone === "accept" ? "lcf-bubble-accept" : tone === "reject" ? "lcf-bubble-reject" : "";
      bubbleEl.hidden = false;
      clearTimeout(bubbleTimer);
      bubbleTimer = setTimeout(() => {
        bubbleEl.hidden = true;
      }, durationMs);
    }

    function clearReaction() {
      if (runtime.reactionClass) {
        stageEl.classList.remove(runtime.reactionClass);
        runtime.reactionClass = "";
      }
      stageEl.classList.remove("lcf-react-confetti");
      const fx = stageEl.querySelector(".lcf-pet-fx");
      if (fx) fx.remove();
    }

    function triggerReaction(animClass, burstKind, tone, message, durationMs = 2200, bypassQuiet = false) {
      if (!cfg.petEnabled) return;
      runtime.lastInteractionAt = Date.now();
      if (!bypassQuiet && cfg.quietMode) {
        if (message) showBubble(message, tone, durationMs, false);
        return;
      }
      if (runtime.idleMode === "sleeping") runtime.idleMode = "awake";
      clearReaction();
      applyIdleClasses();

      if (burstKind) {
        stageEl.insertAdjacentHTML("beforeend", renderBurstFx(burstKind));
        stageEl.classList.add("lcf-react-confetti");
      }
      if (animClass) {
        runtime.reactionClass = animClass;
        stageEl.classList.add(animClass);
      }
      if (message) {
        showBubble(styleMsg(message, cfg.personality), tone, Math.max(durationMs + 1200, 3800), bypassQuiet);
      }

      clearTimeout(reactionTimer);
      reactionTimer = setTimeout(() => {
        clearReaction();
        applyIdleClasses();
      }, durationMs);
    }

    function wakeUp(triggerLook = false) {
      runtime.lastInteractionAt = Date.now();
      if (runtime.idleMode === "sleeping") {
        runtime.idleMode = "awake";
        applyIdleClasses();
      }
      if (triggerLook && runtime.idleMode === "awake" && !cfg.quietMode && cfg.toggles.idle) {
        const chosen = cfg.favAnimations.idle && cfg.favAnimations.idle !== "random" ? cfg.favAnimations.idle : "look";
        if (chosen === "sleep") {
          runtime.idleMode = "sleeping";
        } else {
          runtime.idleMode = "looking";
        }
        applyIdleClasses();
        if (chosen === "look") {
          setTimeout(() => {
            if (runtime.idleMode === "looking") {
              runtime.idleMode = "awake";
              applyIdleClasses();
            }
          }, 2400);
        }
      }
    }

    function recordAchievement(label) {
      if (!label) return;
      if (!runtime.achievements.includes(label)) {
        runtime.achievements.unshift(label);
        runtime.achievements = runtime.achievements.slice(0, 6);
      }
    }

    function renderCompanionTab() {
      const pet = PETS[cfg.species] || PETS.robot;
      const heading = compPanel.querySelector("#lcf-comp-heading");
      const modeBadge = compPanel.querySelector("#lcf-comp-mode-badge");
      const todayEl = compPanel.querySelector("#lcf-stat-today");
      const streakEl = compPanel.querySelector("#lcf-stat-streak");
      const lastSubEl = compPanel.querySelector("#lcf-stat-last-sub");
      const achEl = compPanel.querySelector("#lcf-stat-achievements");

      if (heading) heading.textContent = `${pet.name} · ${pet.role}`;
      if (modeBadge) modeBadge.textContent = cfg.quietMode ? "Quiet Mode" : cfg.petEnabled ? cfg.personality : "Hidden";
      if (todayEl) todayEl.textContent = String(runtime.todaySolvedSlugs.size);
      if (streakEl) streakEl.textContent = `${computeStreak(runtime.solveDayKeys)}d`;
      if (lastSubEl) {
        lastSubEl.textContent = runtime.lastSubmission
          ? `Latest submission: ${runtime.lastSubmission.slug || "problem"} — ${runtime.lastSubmission.verdict}`
          : "Latest submission: none yet";
      }
      if (achEl) {
        achEl.textContent = runtime.achievements.length
          ? `Recent milestones: ${runtime.achievements.join(", ")}`
          : "Recent milestones: solve problems to log milestones";
      }

      // Sync form inputs
      compPanel.querySelector("#lcf-cfg-species").value = cfg.species;
      compPanel.querySelector("#lcf-cfg-size").value = cfg.size;
      compPanel.querySelector("#lcf-cfg-accessory").value = cfg.accessory;
      compPanel.querySelector("#lcf-cfg-expression").value = cfg.expression;
      compPanel.querySelector("#lcf-cfg-personality").value = cfg.personality;
      compPanel.querySelector("#lcf-cfg-color").value = cfg.color;
      compPanel.querySelector("#lcf-cfg-accent").value = cfg.accent;

      compPanel.querySelector("#lcf-fav-greeting").value = cfg.favAnimations.greeting;
      compPanel.querySelector("#lcf-fav-accept").value = cfg.favAnimations.accept;
      compPanel.querySelector("#lcf-fav-reject").value = cfg.favAnimations.reject;
      compPanel.querySelector("#lcf-fav-idle").value = cfg.favAnimations.idle;

      compPanel.querySelector("#lcf-toggle-quiet").checked = !!cfg.quietMode;
      compPanel.querySelector("#lcf-toggle-pet").checked = !!cfg.petEnabled;
      compPanel.querySelector("#lcf-toggle-greetings").checked = !!cfg.toggles.greetings;
      compPanel.querySelector("#lcf-toggle-sounds").checked = !!cfg.toggles.sounds;
      compPanel.querySelector("#lcf-toggle-celebrations").checked = !!cfg.toggles.celebrations;
      compPanel.querySelector("#lcf-toggle-rejections").checked = !!cfg.toggles.rejections;
      compPanel.querySelector("#lcf-toggle-idle").checked = !!cfg.toggles.idle;
      compPanel.querySelector("#lcf-toggle-context").checked = !!cfg.toggles.contextMessages;
    }

    async function saveAll() {
      try {
        await chrome.storage.local.set({
          [STORAGE_KEY]: {
            cfg,
            history: {
              todayKey: runtime.todayKey,
              todaySolvedSlugs: Array.from(runtime.todaySolvedSlugs).slice(-100),
              solveDayKeys: runtime.solveDayKeys.slice(-90),
              achievements: runtime.achievements.slice(0, 6),
              lastSubmission: runtime.lastSubmission,
            },
          },
        });
      } catch (_) {}
    }

    async function loadAll() {
      try {
        const res = await chrome.storage.local.get([STORAGE_KEY, SEEN_SOLVED_KEY, LAST_SESSION_KEY]);
        const saved = res && res[STORAGE_KEY];
        if (saved && typeof saved === "object") {
          if (saved.cfg) {
            Object.assign(cfg, saved.cfg);
            if (saved.cfg.favAnimations) Object.assign(cfg.favAnimations, saved.cfg.favAnimations);
            if (saved.cfg.toggles) Object.assign(cfg.toggles, saved.cfg.toggles);
          }
          if (saved.history) {
            const curDay = localDayKey();
            runtime.todayKey = curDay;
            if (saved.history.todayKey === curDay && Array.isArray(saved.history.todaySolvedSlugs)) {
              runtime.todaySolvedSlugs = new Set(saved.history.todaySolvedSlugs);
            }
            if (Array.isArray(saved.history.solveDayKeys)) {
              runtime.solveDayKeys = saved.history.solveDayKeys;
            }
            if (Array.isArray(saved.history.achievements)) {
              runtime.achievements = saved.history.achievements;
            }
            if (saved.history.lastSubmission) {
              runtime.lastSubmission = saved.history.lastSubmission;
            }
          }
        }
        if (Array.isArray(res && res[SEEN_SOLVED_KEY])) {
          runtime.seenSolvedSlugs = new Set(res[SEEN_SOLVED_KEY].slice(-200));
        }
        if (cfg.pos && typeof cfg.pos.left === "number" && typeof cfg.pos.top === "number") {
          applyPosition(cfg.pos, false);
        }

        const prevSession = res && res[LAST_SESSION_KEY];
        const now = Date.now();
        await chrome.storage.local.set({ [LAST_SESSION_KEY]: now });

        if (!runtime.greetedThisLoad) {
          runtime.greetedThisLoad = true;
          if (cfg.petEnabled && !cfg.quietMode && cfg.toggles.greetings) {
            const awayMs = typeof prevSession === "number" ? now - prevSession : 0;
            const isChallengePath = /\/(explore|contest|studyplan)/i.test(location.pathname);
            let pool = MESSAGES.greetingNewProblem;
            if (cfg.toggles.contextMessages) {
              if (isChallengePath) pool = MESSAGES.greetingChallenge;
              else if (awayMs > 15 * 60 * 1000) pool = MESSAGES.greetingReturn;
            }
            const msg = pickRandom(pool, runtime.lastBubbleText);
            setTimeout(() => {
              wakeUp(false);
              showBubble(styleMsg(msg, cfg.personality), "neutral", 4000);
              playTone("greet", !cfg.quietMode && cfg.toggles.sounds);
            }, 500);
          }
        }
      } catch (_) {}
      applyVisuals();
      updatePanelOrientation();
    }

    async function onRouteChange(slug, metaInfo) {
      if (!slug || slug === runtime.lastProblemSlug) return;
      runtime.lastProblemSlug = slug;
      if (!runtime.greetedThisLoad || !cfg.petEnabled || cfg.quietMode) return;
      if (!cfg.toggles.contextMessages) return;

      const isHard = metaInfo && metaInfo.l === 3;
      const msg = isHard
        ? pickRandom(MESSAGES.hardProblem, runtime.lastBubbleText)
        : pickRandom(MESSAGES.greetingNewProblem, runtime.lastBubbleText);
      wakeUp(true);
      showBubble(styleMsg(msg, cfg.personality), "neutral", 3600);
    }

    const CELEBRATIONS = [
      { key: "jump", cls: "lcf-react-jump", burst: "confetti" },
      { key: "dance", cls: "lcf-react-dance", burst: "confetti" },
      { key: "spin", cls: "lcf-react-spin", burst: "confetti" },
    ];

    const REJECTIONS = [
      { key: "sad", cls: "lcf-react-sad", burst: null },
      { key: "fall", cls: "lcf-react-fall", burst: null },
      { key: "shake", cls: "lcf-react-shake", burst: null },
    ];

    async function onSubmissionAccepted(detail, metaInfo) {
      const id = detail && detail.submissionId ? String(detail.submissionId) : "";
      if (!id || runtime.handledSubmissionIds.has(id)) return;
      runtime.handledSubmissionIds.add(id);
      if (runtime.handledSubmissionIds.size > 150) {
        runtime.handledSubmissionIds.delete(runtime.handledSubmissionIds.values().next().value);
      }

      const slug = (detail && detail.slug) || getSlugFallback();
      const today = localDayKey();
      if (runtime.todayKey !== today) {
        runtime.todayKey = today;
        runtime.todaySolvedSlugs.clear();
      }
      if (slug) {
        runtime.todaySolvedSlugs.add(slug);
        if (!runtime.solveDayKeys.includes(today)) {
          runtime.solveDayKeys.push(today);
        }
      }

      let milestoneHit = false;
      if (slug && !runtime.seenSolvedSlugs.has(slug)) {
        runtime.seenSolvedSlugs.add(slug);
        const totalSeen = runtime.seenSolvedSlugs.size;
        if (totalSeen > 0 && totalSeen % 10 === 0) {
          milestoneHit = true;
          recordAchievement(`${totalSeen} Problems Solved`);
        }
        try {
          await chrome.storage.local.set({ [SEEN_SOLVED_KEY]: Array.from(runtime.seenSolvedSlugs).slice(-200) });
        } catch (_) {}
      }

      const isHard = metaInfo && metaInfo.l === 3;
      if (isHard) recordAchievement("Hard Problem Cleared");
      if (runtime.todaySolvedSlugs.size >= 3) recordAchievement("3+ Solved Today");

      runtime.lastSubmission = {
        slug: slug || "unknown",
        verdict: "Accepted",
        at: Date.now(),
      };
      await saveAll();
      renderCompanionTab();

      const msg = milestoneHit && cfg.toggles.contextMessages
        ? pickRandom(MESSAGES.milestone, runtime.lastBubbleText)
        : isHard && cfg.toggles.contextMessages
        ? pickRandom(MESSAGES.acceptedHard, runtime.lastBubbleText)
        : pickRandom(MESSAGES.accepted, runtime.lastBubbleText);

      const favKey = cfg.favAnimations.accept;
      const chosen =
        (favKey && favKey !== "random" && CELEBRATIONS.find((c) => c.key === favKey)) ||
        CELEBRATIONS[Math.floor(Math.random() * CELEBRATIONS.length)];

      const animCls = !cfg.quietMode && cfg.toggles.celebrations ? chosen.cls : "";
      const burstKind = !cfg.quietMode && cfg.toggles.celebrations ? chosen.burst : null;
      triggerReaction(animCls, burstKind, "accept", msg, 2400);
      playTone("accept", !cfg.quietMode && cfg.toggles.sounds);
    }

    async function onSubmissionRejected(detail) {
      const id = detail && detail.submissionId ? String(detail.submissionId) : "";
      if (id) {
        const key = "rej:" + id;
        if (runtime.handledSubmissionIds.has(key)) return;
        runtime.handledSubmissionIds.add(key);
        if (runtime.handledSubmissionIds.size > 150) {
          runtime.handledSubmissionIds.delete(runtime.handledSubmissionIds.values().next().value);
        }
      }

      const slug = (detail && detail.slug) || getSlugFallback();
      const verdict = detail && detail.statusMsg ? detail.statusMsg : "Rejected";
      runtime.lastSubmission = {
        slug: slug || "unknown",
        verdict,
        at: Date.now(),
      };
      await saveAll();
      renderCompanionTab();

      const favKey = cfg.favAnimations.reject;
      const chosen =
        (favKey && favKey !== "random" && REJECTIONS.find((r) => r.key === favKey)) ||
        REJECTIONS[Math.floor(Math.random() * REJECTIONS.length)];

      const animCls = !cfg.quietMode && cfg.toggles.rejections ? chosen.cls : "";
      const msg = `${pickRandom(MESSAGES.rejected, runtime.lastBubbleText)} (${verdict})`;
      triggerReaction(animCls, null, "reject", msg, 2200);
      playTone("reject", !cfg.quietMode && cfg.toggles.sounds);
    }

    function getSlugFallback() {
      const m = location.pathname.match(/^\/problems\/([^/]+)/);
      return m ? m[1] : "";
    }

    // Wire Companion tab toggle with existing tabs in #lcf-panel
    if (tabCompanion) {
      tabCompanion.onclick = () => {
        for (const t of panel.querySelectorAll(".lcf-tab")) {
          t.classList.toggle("active", t === tabCompanion);
        }
        const statusEl = panel.querySelector("#lcf-status");
        const listEl = panel.querySelector("#lcf-list");
        const feedEl = panel.querySelector("#lcf-feed");
        const boardEl = panel.querySelector("#lcf-board");
        if (statusEl) statusEl.hidden = true;
        if (listEl) listEl.hidden = true;
        if (footEl) footEl.hidden = true;
        if (feedEl) feedEl.hidden = true;
        if (boardEl) boardEl.hidden = true;
        compPanel.hidden = false;
        renderCompanionTab();
      };

      for (const otherId of ["#lcf-tab-problem", "#lcf-tab-recent", "#lcf-tab-board"]) {
        const elBtn = panel.querySelector(otherId);
        if (elBtn) {
          elBtn.addEventListener("click", () => {
            tabCompanion.classList.remove("active");
            compPanel.hidden = true;
          });
        }
      }
    }

    // Customization & toggle listeners
    compPanel.querySelector("#lcf-cfg-species").addEventListener("change", (e) => {
      cfg.species = e.target.value;
      const pet = PETS[cfg.species] || PETS.robot;
      cfg.color = pet.defaultColor;
      cfg.accent = pet.defaultAccent;
      applyVisuals();
      saveAll();
    });

    compPanel.querySelector("#lcf-cfg-size").addEventListener("change", (e) => {
      cfg.size = e.target.value;
      applySizeVars();
      if (cfg.pos) applyPosition(cfg.pos, false);
      saveAll();
    });

    compPanel.querySelector("#lcf-cfg-accessory").addEventListener("change", (e) => {
      cfg.accessory = e.target.value;
      applyVisuals();
      saveAll();
    });

    compPanel.querySelector("#lcf-cfg-expression").addEventListener("change", (e) => {
      cfg.expression = e.target.value;
      applyVisuals();
      saveAll();
    });

    compPanel.querySelector("#lcf-cfg-personality").addEventListener("change", (e) => {
      cfg.personality = e.target.value;
      renderCompanionTab();
      saveAll();
    });

    compPanel.querySelector("#lcf-cfg-color").addEventListener("input", (e) => {
      cfg.color = e.target.value;
      applyVisuals();
      saveAll();
    });

    compPanel.querySelector("#lcf-cfg-accent").addEventListener("input", (e) => {
      cfg.accent = e.target.value;
      applyVisuals();
      saveAll();
    });

    for (const [field, key] of [
      ["#lcf-fav-greeting", "greeting"],
      ["#lcf-fav-accept", "accept"],
      ["#lcf-fav-reject", "reject"],
      ["#lcf-fav-idle", "idle"],
    ]) {
      compPanel.querySelector(field).addEventListener("change", (e) => {
        cfg.favAnimations[key] = e.target.value;
        saveAll();
      });
    }

    compPanel.querySelector("#lcf-prev-greet").addEventListener("click", () => {
      const msg = pickRandom(MESSAGES.greetingNewProblem, runtime.lastBubbleText);
      triggerReaction("lcf-react-jump", null, "neutral", msg, 1800, true);
    });
    compPanel.querySelector("#lcf-prev-accept").addEventListener("click", () => {
      const fav = cfg.favAnimations.accept;
      const chosen = (fav && fav !== "random" && CELEBRATIONS.find((c) => c.key === fav)) || CELEBRATIONS[0];
      triggerReaction(chosen.cls, chosen.burst, "accept", pickRandom(MESSAGES.accepted, runtime.lastBubbleText), 2200, true);
    });
    compPanel.querySelector("#lcf-prev-reject").addEventListener("click", () => {
      const fav = cfg.favAnimations.reject;
      const chosen = (fav && fav !== "random" && REJECTIONS.find((r) => r.key === fav)) || REJECTIONS[0];
      triggerReaction(chosen.cls, null, "reject", pickRandom(MESSAGES.rejected, runtime.lastBubbleText), 2000, true);
    });
    compPanel.querySelector("#lcf-snap-corner").addEventListener("click", () => {
      snapToNextCorner();
    });

    compPanel.querySelector("#lcf-toggle-quiet").addEventListener("change", (e) => {
      cfg.quietMode = e.target.checked;
      if (cfg.quietMode) {
        clearReaction();
        bubbleEl.hidden = true;
      }
      applyIdleClasses();
      renderCompanionTab();
      saveAll();
    });

    compPanel.querySelector("#lcf-toggle-pet").addEventListener("change", (e) => {
      cfg.petEnabled = e.target.checked;
      applySizeVars();
      renderCompanionTab();
      saveAll();
    });

    const toggleMap = [
      ["#lcf-toggle-greetings", "greetings"],
      ["#lcf-toggle-sounds", "sounds"],
      ["#lcf-toggle-celebrations", "celebrations"],
      ["#lcf-toggle-rejections", "rejections"],
      ["#lcf-toggle-idle", "idle"],
      ["#lcf-toggle-context", "contextMessages"],
    ];
    for (const [sel, prop] of toggleMap) {
      compPanel.querySelector(sel).addEventListener("change", (e) => {
        cfg.toggles[prop] = e.target.checked;
        applyIdleClasses();
        saveAll();
      });
    }

    // Blink & idle loops
    const blinkInterval = setInterval(() => {
      if (document.hidden || runtime.idleMode === "sleeping" || runtime.reactionClass) return;
      if (!cfg.petEnabled || cfg.quietMode || !cfg.toggles.idle) return;
      stageEl.classList.add("lcf-blinking");
      setTimeout(() => stageEl.classList.remove("lcf-blinking"), 150);
    }, 4200);

    const idleInterval = setInterval(() => {
      if (document.hidden || runtime.reactionClass) return;
      if (!cfg.petEnabled || cfg.quietMode || !cfg.toggles.idle) return;
      const idleForMs = Date.now() - runtime.lastInteractionAt;
      if (idleForMs > 90000 && runtime.idleMode !== "sleeping" && panel.hidden) {
        runtime.idleMode = "sleeping";
        applyIdleClasses();
        return;
      }
      if (runtime.idleMode === "awake" && Math.random() < 0.35) {
        runtime.idleMode = "looking";
        applyIdleClasses();
        setTimeout(() => {
          if (runtime.idleMode === "looking") {
            runtime.idleMode = "awake";
            applyIdleClasses();
          }
        }, 2400);
      }
    }, 12000);

    // Dragging anywhere on screen
    let dragActive = false;
    let dragMoved = false;
    let startX = 0;
    let startY = 0;
    let origLeft = 0;
    let origTop = 0;

    toggleBtn.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || !cfg.petEnabled) return;
      wakeUp(false);
      const rect = root.getBoundingClientRect();
      dragActive = true;
      dragMoved = false;
      startX = e.clientX;
      startY = e.clientY;
      origLeft = rect.left;
      origTop = rect.top;
      toggleBtn.setPointerCapture(e.pointerId);
      toggleBtn.classList.add("lcf-dragging");
    });

    toggleBtn.addEventListener("pointermove", (e) => {
      if (!dragActive) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (!dragMoved && Math.hypot(dx, dy) > 5) dragMoved = true;
      if (dragMoved) applyPosition({ left: origLeft + dx, top: origTop + dy }, false);
    });

    const finishDrag = (e) => {
      if (!dragActive) return;
      dragActive = false;
      toggleBtn.classList.remove("lcf-dragging");
      if (toggleBtn.hasPointerCapture && toggleBtn.hasPointerCapture(e.pointerId)) {
        try {
          toggleBtn.releasePointerCapture(e.pointerId);
        } catch (_) {}
      }
      if (dragMoved) {
        runtime.justDragged = true;
        saveAll();
        setTimeout(() => {
          runtime.justDragged = false;
        }, 0);
      }
    };

    toggleBtn.addEventListener("pointerup", finishDrag);
    toggleBtn.addEventListener("pointercancel", finishDrag);

    window.addEventListener("resize", () => {
      if (cfg.pos) applyPosition(cfg.pos, true);
      else updatePanelOrientation();
    });

    loadAll();

    return {
      consumeDragClick: () => {
        if (runtime.justDragged) {
          runtime.justDragged = false;
          return true;
        }
        return false;
      },
      wakeUp,
      onRouteChange,
      onSubmissionAccepted,
      onSubmissionRejected,
      showBubble,
      destroy: () => {
        clearInterval(blinkInterval);
        clearInterval(idleInterval);
        clearTimeout(bubbleTimer);
        clearTimeout(reactionTimer);
      },
    };
  }

  window.__lcfPet = { attach, pets: PETS };
})();
