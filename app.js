(() => {
  const DATA = window.EXAM_DATA;
  const STORE_KEY = 'mayuan_maogai_prep_v1';

  const defaultState = {
    subject: 'mayuan',     // 'mayuan' | 'maogai'
    tab: 'objective',      // 'objective' | 'fill' | 'essay' | 'wrong' | 'guide'
    studyMode: 'quiz',     // 'quiz' | 'recite'
    objType: 'all',        // 'all' | 'single' | 'multi' | 'judge'
    recentOnly: false,
    hotEssayOnly: false,
    maskMode: false,
    notesFoldAll: false,
    notesCollapsed: {},
    notesHotOnly: false,
    notesChapter: 'all',
    wrongFilter: 'wrong',  // 'wrong' | 'star' | 'all'
    wrongSessionAnswers: {}, // fresh attempt state when practicing inside 错题本
    chapter: 'all',
    search: '',
    index: 0,
    showSheet: false,
    drawerOpen: false,
    theme: 'light',
    font: 'xiaobiaosong',  // 'xiaobiaosong' | 'fangsong' | 'sans'
    // Persistent user progress
    answers: {},           // { id: { chosen, correct } }
    wrongIds: [],          // [ id ]
    starIds: [],           // [ id ]
    masteredIds: [],       // [ id ]
    fillShowAll: false
  };

  let state = { ...defaultState };
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
    state = { ...defaultState, ...saved, index: 0, showSheet: false };
  } catch (e) {}

  function saveState() {
    try {
      const toSave = {
        subject: state.subject,
        theme: state.theme,
        font: state.font,
        studyMode: state.studyMode,
        answers: state.answers,
        wrongIds: state.wrongIds,
        starIds: state.starIds,
        masteredIds: state.masteredIds
      };
      localStorage.setItem(STORE_KEY, JSON.stringify(toSave));
    } catch (e) {}
  }

  // Apply theme & font immediately
  function applyAppearance() {
    document.documentElement.setAttribute('data-theme', state.theme);
    document.documentElement.setAttribute('data-font', state.font);
    const themeBtn = document.getElementById('btnTheme');
    if (themeBtn) themeBtn.textContent = state.theme === 'dark' ? '☀️' : '🌙';
    const drawer = document.getElementById('topDrawer');
    const drawerBtn = document.getElementById('btnDrawer');
    if (drawer) drawer.classList.toggle('open', state.drawerOpen);
    if (drawerBtn) drawerBtn.classList.toggle('active', state.drawerOpen);
    const fontSelect = document.getElementById('fontSelect');
    if (fontSelect) fontSelect.value = state.font;
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function renderRichText(raw) {
    let html = escapeHtml(raw);
    // !!red critical!!
    html = html.replace(/!!(.+?)!!/g, '<span class="hl-red">$1</span>');
    // ==yellow highlight==
    html = html.replace(/==(.+?)==/g, '<mark class="hl-yellow" title="点击可切换遮挡/显示">$1</mark>');
    return html;
  }

  function isRecentSource(src) {
    return /真题/.test(src || '');
  }

  // Canonical textbook chapter order so knowledge points are ALWAYS strictly ordered!
  function chapterOrderRank(ch) {
    if (!ch) return 999;
    if (ch.includes('导论') || ch.includes('绪论')) return 0;
    const map = [
      ['第一章', 1], ['第二章', 2], ['第三章', 3], ['第四章', 4], ['第五章', 5],
      ['第六章', 6], ['第七章', 7], ['第八章', 8], ['第九章', 9], ['第十章', 10],
      ['第十一章', 11], ['第十二章', 12], ['第十三章', 13], ['第十四章', 14], ['第十五章', 15]
    ];
    for (const [k, v] of map) {
      if (ch.includes(k)) {
        // Distinguish 毛概 第八章 科学发展观 (23版) vs 第八章 习近平... (突击课)
        if (k === '第八章' && ch.includes('习近平')) return 8.5;
        return v;
      }
    }
    if (ch.includes('论文') || ch.includes('综合')) return 99;
    return 50;
  }

  function getOrderedNotes(subject) {
    const all = DATA.essays.filter(e => e.subject === subject);
    // Group by chapter in strict textbook order
    const byCh = new Map();
    for (const item of all) {
      const ch = item.chapter || '其他重点';
      if (!byCh.has(ch)) byCh.set(ch, []);
      byCh.get(ch).push(item);
    }
    const sortedChapters = [...byCh.keys()].sort((a, b) => chapterOrderRank(a) - chapterOrderRank(b));
    return sortedChapters.map(ch => ({ chapter: ch, items: byCh.get(ch) }));
  }

  function getChaptersForCurrent() {
    let pool = [];
    if (state.tab === 'objective') pool = DATA.objective.filter(q => q.subject === state.subject);
    else if (state.tab === 'fill') pool = DATA.fill.filter(q => q.subject === state.subject);
    else if (state.tab === 'essay') pool = DATA.essays.filter(q => q.subject === state.subject && isRecentSource(q.source));
    else if (state.tab === 'notes') pool = DATA.essays.filter(q => q.subject === state.subject);
    const seen = [];
    for (const item of pool) {
      if (item.chapter && !seen.includes(item.chapter)) seen.push(item.chapter);
    }
    return seen.sort((a, b) => chapterOrderRank(a) - chapterOrderRank(b));
  }

  function updateStats() {
    const sub = state.subject;
    const subObj = DATA.objective.filter(q => q.subject === sub);
    const subFill = DATA.fill.filter(q => q.subject === sub);
    const subEssay = DATA.essays.filter(q => q.subject === sub);

    let doneObj = 0, rightObj = 0;
    subObj.forEach(q => {
      const a = state.answers[q.id];
      if (a) {
        doneObj++;
        if (a.correct) rightObj++;
      }
    });
    const acc = doneObj ? Math.round((rightObj / doneObj) * 100) + '%' : '—';
    const subWrong = state.wrongIds.filter(id => id.includes(`_${sub}_`)).length;
    const subMastered = subEssay.filter(e => state.masteredIds.includes(e.id)).length;

    document.getElementById('statObj').textContent = `${doneObj} / ${subObj.length}`;
    document.getElementById('statObjSub').textContent = `正确率 ${acc} · 含近两年真题`;

    document.getElementById('statFill').textContent = `${subFill.length} 题`;
    document.getElementById('statFillSub').textContent = `必背核心关键词挖空`;

    document.getElementById('statEssay').textContent = `${subMastered} / ${subEssay.length}`;
    document.getElementById('statEssaySub').textContent = `已背会打卡 · 荧光笔批注`;

    document.getElementById('statWrong').textContent = `${subWrong} 错 / ${state.starIds.filter(id => id.includes(`_${sub}_`)).length} 藏`;
    document.getElementById('statWrongSub').textContent = `考前一晚精准复盘`;

    // Update tab badges
    document.getElementById('badgeObj').textContent = subObj.length;
    document.getElementById('badgeFill').textContent = subFill.length;
    const notesBadge = document.getElementById('badgeNotes');
    if (notesBadge) notesBadge.textContent = subEssay.length;
    const recentEssayCount = subEssay.filter(e => isRecentSource(e.source)).length;
    document.getElementById('badgeEssay').textContent = recentEssayCount || subEssay.length;
    const wrongStarCount = new Set([
      ...state.wrongIds.filter(id => id.includes(`_${sub}_`)),
      ...state.starIds.filter(id => id.includes(`_${sub}_`))
    ]).size;
    document.getElementById('badgeWrong').textContent = wrongStarCount;
  }

  function renderToolbar() {
    const bar = document.getElementById('toolbar');
    if (state.tab === 'guide') {
      bar.style.display = 'none';
      return;
    }
    bar.style.display = 'flex';
    const chapters = getChaptersForCurrent();
    const chOpts = `<option value="all">全部章节</option>` +
      chapters.map(c => `<option value="${escapeHtml(c)}" ${state.chapter === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('');

    if (state.tab === 'objective') {
      bar.innerHTML = `
        <button class="pill-toggle ${state.studyMode === 'quiz' ? 'active' : ''}" data-act="mode" data-val="quiz">✍️ 刷题自测</button>
        <button class="pill-toggle ${state.studyMode === 'recite' ? 'active' : ''}" data-act="mode" data-val="recite">👀 背题模式(直出答案)</button>
        <button class="pill-toggle ${state.recentOnly ? 'active' : ''}" data-act="toggleRecent">🔥 仅看近两年真题</button>
        <select id="selObjType">
          <option value="all" ${state.objType === 'all' ? 'selected' : ''}>全部题型</option>
          <option value="single" ${state.objType === 'single' ? 'selected' : ''}>单选题</option>
          <option value="multi" ${state.objType === 'multi' ? 'selected' : ''}>多选题</option>
          <option value="judge" ${state.objType === 'judge' ? 'selected' : ''}>判断题</option>
        </select>
        <select id="selChapter">${chOpts}</select>
        <input type="text" id="searchInput" class="search-input" placeholder="搜题干或考点关键词..." value="${escapeHtml(state.search)}" />
      `;
    } else if (state.tab === 'fill') {
      bar.innerHTML = `
        <button class="pill-toggle ${state.fillShowAll ? 'yellow-active' : ''}" data-act="toggleFillAll">
          ${state.fillShowAll ? '🙈 隐藏全部答案' : '💡 一键显示全部答案'}
        </button>
        <select id="selChapter">${chOpts}</select>
        <input type="text" id="searchInput" class="search-input" placeholder="搜填空关键词..." value="${escapeHtml(state.search)}" />
      `;
    } else if (state.tab === 'essay') {
      bar.innerHTML = `
        <button class="pill-toggle ${state.maskMode ? 'yellow-active' : ''}" data-act="toggleMask">
          ${state.maskMode ? '🔓 退出遮挡(显示全部荧光词)' : '🟡 遮挡重点词自测(点击翻开)'}
        </button>
        <button class="pill-toggle ${state.hotEssayOnly ? 'active' : ''}" data-act="toggleHotEssay">🔥 仅看真题/常考高频大题</button>
        <select id="selChapter">${chOpts}</select>
        <input type="text" id="searchInput" class="search-input" placeholder="搜大题题目或采分点..." value="${escapeHtml(state.search)}" />
      `;
    } else if (state.tab === 'wrong') {
      bar.innerHTML = `
        <button class="pill-toggle ${state.wrongFilter === 'wrong' ? 'active' : ''}" data-act="setWrongFilter" data-val="wrong">❌ 仅刷错题</button>
        <button class="pill-toggle ${state.wrongFilter === 'star' ? 'active' : ''}" data-act="setWrongFilter" data-val="star">★ 仅看收藏</button>
        <button class="pill-toggle ${state.wrongFilter === 'all' ? 'active' : ''}" data-act="setWrongFilter" data-val="all">全部</button>
        <button class="tool-btn" data-act="resetWrongSession">🔄 重刷错题</button>
        <button class="tool-btn" data-act="clearWrong">🧹 清空错题</button>
      `;
    }
  }

  function renderObjectiveCard(q, idx) {
    const inWrongPractice = state.tab === 'wrong' && state.wrongFilter !== 'star';
    const rec = inWrongPractice ? state.wrongSessionAnswers[q.id] : state.answers[q.id];
    const isRecite = !inWrongPractice && state.studyMode === 'recite';
    const showResult = isRecite || Boolean(rec);
    const starred = state.starIds.includes(q.id);
    const typeLabel = q.type === 'single' ? '单选题' : (q.type === 'multi' ? '多选题' : '判断题');
    const isRecent = isRecentSource(q.source);

    let optsHtml = '';
    if (q.type === 'judge') {
      const jOpts = [{ k: 'T', v: '正确（√）' }, { k: 'F', v: '错误（×）' }];
      optsHtml = `<div class="options-list">` + jOpts.map(o => {
        let cls = '';
        if (showResult) {
          if (o.k === q.answer) cls = 'correct locked';
          else if (rec && rec.chosen === o.k && o.k !== q.answer) cls = 'wrong locked';
          else cls = 'locked';
        }
        return `<button class="opt-btn ${cls}" data-act="pickSingle" data-id="${q.id}" data-key="${o.k}">
          <span class="opt-key">${o.k}</span><span>${o.v}</span>
        </button>`;
      }).join('') + `</div>`;
    } else if (q.type === 'single') {
      optsHtml = `<div class="options-list">` + Object.entries(q.options || {}).map(([k, v]) => {
        let cls = '';
        if (showResult) {
          if (k === q.answer) cls = 'correct locked';
          else if (rec && rec.chosen === k && k !== q.answer) cls = 'wrong locked';
          else cls = 'locked';
        }
        return `<button class="opt-btn ${cls}" data-act="pickSingle" data-id="${q.id}" data-key="${k}">
          <span class="opt-key">${k}</span><span>${escapeHtml(v)}</span>
        </button>`;
      }).join('') + `</div>`;
    } else {
      // Multi-choice
      const pending = (window._multiTemp && window._multiTemp[q.id]) || [];
      optsHtml = `<div class="options-list">` + Object.entries(q.options || {}).map(([k, v]) => {
        let cls = '';
        if (showResult) {
          const inAns = q.answer.includes(k);
          const inChosen = rec && rec.chosen.includes(k);
          if (inAns) cls = 'correct locked';
          else if (inChosen && !inAns) cls = 'wrong locked';
          else cls = 'locked';
        } else if (pending.includes(k)) {
          cls = 'selected';
        }
        return `<button class="opt-btn ${cls}" data-act="toggleMulti" data-id="${q.id}" data-key="${k}">
          <span class="opt-key">${k}</span><span>${escapeHtml(v)}</span>
        </button>`;
      }).join('') + `</div>`;
      if (!showResult) {
        optsHtml += `<div class="multi-actions">
          <button class="primary-btn" data-act="submitMulti" data-id="${q.id}">提交多选答案</button>
          <span style="font-size:12.5px;color:var(--ink-muted)">已选：${pending.sort().join('') || '无'}</span>
        </div>`;
      }
    }

    const ansText = q.type === 'judge' ? (q.answer === 'T' ? '正确 (√)' : '错误 (×)') : q.answer;
    const statusBadge = rec
      ? (rec.correct
          ? `<span style="color:var(--emerald);font-weight:700">${inWrongPractice ? '✓ 攻克错题！已自动移出错题本' : '✓ 回答正确'}</span>`
          : `<span style="color:var(--crimson);font-weight:700">✗ 你的选择：${rec.chosen}（${inWrongPractice ? '仍保留在错题本中' : '已加入错题本'}）</span>`)
      : '';

    const expHtml = showResult ? `
      <div class="exp-box">
        <div class="exp-title">💡 标准答案：${ansText} &nbsp; ${statusBadge}</div>
        <div>${escapeHtml(q.exp || '')}</div>
      </div>` : '';

    return `
      <article class="card">
        <div class="card-meta">
          <div class="meta-left">
            <span class="tag tag-type">${typeLabel}</span>
            ${isRecent ? `<span class="tag tag-hot">🔥 ${escapeHtml(q.source)}</span>` : `<span class="tag tag-source">${escapeHtml(q.source)}</span>`}
            <span class="tag tag-chapter">${escapeHtml(q.chapter)}</span>
          </div>
          <div class="meta-right">
            ${rec ? `<button class="icon-btn" data-act="redoObj" data-id="${q.id}">↻ 重做</button>` : ''}
            <button class="icon-btn ${starred ? 'starred' : ''}" data-act="star" data-id="${q.id}">${starred ? '★ 已收藏' : '☆ 收藏'}</button>
          </div>
        </div>
        <h3 class="q-stem"><span class="q-num">${idx}.</span>${escapeHtml(q.stem)}</h3>
        ${optsHtml}
        ${expHtml}
      </article>
    `;
  }

  function renderFillCard(q, idx) {
    const starred = state.starIds.includes(q.id);
    const inWrongPractice = state.tab === 'wrong' && state.wrongFilter !== 'star';
    const rec = inWrongPractice ? state.wrongSessionAnswers[q.id] : state.answers[q.id];
    const showAns = (!inWrongPractice && state.fillShowAll) || Boolean(rec);
    const val = (!inWrongPractice && state.fillShowAll) ? q.answer : (rec ? rec.chosen : '');
    const inputCls = (!inWrongPractice && state.fillShowAll) ? 'correct' : (rec ? (rec.correct ? 'correct' : 'wrong') : '');

    return `
      <article class="card">
        <div class="card-meta">
          <div class="meta-left">
            <span class="tag tag-type">填空题</span>
            ${q.hot ? `<span class="tag tag-hot">⭐ 高频必背词</span>` : ''}
            <span class="tag tag-chapter">${escapeHtml(q.chapter)}</span>
          </div>
          <button class="icon-btn ${starred ? 'starred' : ''}" data-act="star" data-id="${q.id}">${starred ? '★ 已收藏' : '☆ 收藏'}</button>
        </div>
        <div class="fill-sentence">
          <span class="q-num">${idx}.</span>
          ${escapeHtml(q.before)}
          <input type="text" class="fill-input ${inputCls}" id="in_${q.id}" data-fill-id="${q.id}"
            value="${escapeHtml(val)}" placeholder="填入核心词..." />
          ${escapeHtml(q.after)}
        </div>
        <div class="fill-actions">
          <button class="primary-btn" data-act="checkFill" data-id="${q.id}">核对答案</button>
          <button class="tool-btn" data-act="hintFill" data-id="${q.id}">🔍 提示首字</button>
          <button class="tool-btn" data-act="revealFill" data-id="${q.id}">👀 直接看答案</button>
        </div>
        ${showAns ? `
          <div class="exp-box">
            <div class="exp-title">💡 标准答案：<mark class="hl-yellow">${escapeHtml(q.answer)}</mark>
              ${rec && !state.fillShowAll ? (rec.correct ? ' <span style="color:var(--emerald)">✓ 回答准确！</span>' : ' <span style="color:var(--crimson)">✗ 再记一遍</span>') : ''}
            </div>
            <div>${escapeHtml(q.exp)}</div>
          </div>` : ''}
      </article>
    `;
  }

  function renderEssayCard(e, idx) {
    const starred = state.starIds.includes(e.id);
    const mastered = state.masteredIds.includes(e.id);

    const ptsHtml = e.points.map(p => `<div class="essay-point">${renderRichText(p)}</div>`).join('');
    return `
      <article class="card ${state.maskMode ? 'mask-mode' : ''}">
        <div class="card-meta">
          <div class="meta-left">
            <span class="tag tag-type">${escapeHtml(e.kind || '大题背诵')}</span>
            ${e.hot ? `<span class="tag tag-hot">${escapeHtml(e.hot)}</span>` : ''}
            <span class="tag tag-source">${escapeHtml(e.source)}</span>
            <span class="tag tag-chapter">${escapeHtml(e.chapter)}</span>
          </div>
          <div style="display:flex;gap:6px">
            <button class="icon-btn ${mastered ? 'mastered' : ''}" data-act="master" data-id="${e.id}">${mastered ? '✓ 已背会' : '○ 打卡背会'}</button>
            <button class="icon-btn ${starred ? 'starred' : ''}" data-act="star" data-id="${e.id}">${starred ? '★ 已收藏' : '☆ 收藏'}</button>
          </div>
        </div>
        <h3 class="essay-title"><span class="q-num">${idx}.</span>${escapeHtml(e.title)}</h3>
        <div class="essay-points">${ptsHtml}</div>
        ${e.tip ? `<div class="tip-box"><span>🧭</span><div><strong>零基础助记：</strong>${escapeHtml(e.tip)}</div></div>` : ''}
      </article>
    `;
  }

  function renderGuideTab() {
    const errataHtml = DATA.errata.map(er => `
      <div class="errata-item">
        <div class="errata-src">✓ ${escapeHtml(er.source)}</div>
        <div style="color:var(--ink-secondary);margin-bottom:3px">原资料问题：${escapeHtml(er.original)}</div>
        <div style="color:var(--ink);font-weight:600">核查修正：${escapeHtml(er.fixed)}</div>
      </div>
    `).join('');

    return `
      <div class="guide-grid">
        <div class="card">
          <h3 class="essay-title">🚀 考前 3 天零基础急救路线</h3>
          <div class="essay-points" style="font-size:15px">
            <div class="essay-point"><strong>第 1 天（保客观题半壁江山）：</strong>切换到「客观题刷题」→ 打开<strong>「🔥 仅看近两年真题」+「👀 背题模式」</strong>，把 24-25、25-26 真题快速过两遍，再刷高频填空题。</div>
            <div class="essay-point"><strong>第 2 天（攻克大题核心采分点）：</strong>进入「大题背诵专区」→ 勾选<strong>「🔥 仅看真题/常考高频大题」</strong>，开启<strong>「🟡 遮挡重点词自测」</strong>，优先背熟马原第 1~3 章哲学原理与毛概前 5 章总路线/历史地位。</div>
            <div class="essay-point"><strong>第 3 天（查漏补缺 + 模拟套话）：</strong>只刷「错题本 & 收藏夹」，并把毛概 800 字小论文万能框架、马原材料题「先默写原理+再扣材料」公式背熟！</div>
          </div>
        </div>
        <div class="card">
          <h3 class="essay-title">📌 西南大学高分学姐经验与不考范围提示</h3>
          <div class="essay-points" style="font-size:15px">
            <div class="essay-point"><strong>马原分值分布：</strong>哲学部分（1~3章）占 <strong>60% 以上</strong>，简答题 4 题通常为「哲学2 + 政经1 + 科社1」，材料分析题几乎全在哲学（尤其第3章唯物史观、科技/文化/人民群众）。</div>
            <div class="essay-point"><strong>马原参考不考范围（以本学期任课老师为准）：</strong><span class="hl-red">导论四五、1.2.4、1.3、2.3、3.3.3、4.1.4、4.2.3、4.3、5.2、5.3.1、6.1、7.2、7.3</span>。</div>
            <div class="essay-point"><strong>毛概材料题 & 800字论文“是为怎”高分模板：</strong>材料一按简答题分点作答；材料二论文先定论题 → <strong>是什么</strong>（按时间轴串联毛泽东思想/邓小平理论等成果）→ <strong>为什么</strong>（结合形成条件与意义）→ <strong>怎么做</strong>（升华到新时代青年责任担当并点题）。</div>
          </div>
        </div>
        <div class="card">
          <h3 class="essay-title">🎨 彩色批注图例说明</h3>
          <div class="essay-points" style="font-size:15px">
            <div class="essay-point"><mark class="hl-yellow">黄色荧光笔高亮</mark>：阅卷老师最看重的<strong>核心采分点/必背关键词</strong>，开启“遮挡自测”后可点击逐个翻开默写。</div>
            <div class="essay-point"><span class="hl-red">朱砂红重点批注</span>：高频真题命题点、分问提示或最容易踩坑的区分项。</div>
            <div class="essay-point" style="background:var(--indigo-soft);color:var(--indigo)">🧭 <strong>靛蓝记忆卡</strong>：大白话通俗解读与速记口诀，帮你零基础先听懂再背诵。</div>
          </div>
        </div>
      </div>
      <div class="card">
        <h3 class="essay-title">🛡️ 原题库资料核查与纠错报告（已全部在网页中自动修正）</h3>
        <p style="font-family:var(--font-ui);font-size:14px;color:var(--ink-secondary);margin-top:-4px;margin-bottom:16px">
          针对你提供的 23 份压缩包原始资料，我已逐一核验文字层、扫描件与参考答案，以下错漏均已修正完毕，放心背诵：
        </p>
        ${errataHtml}
      </div>
    `;
  }

  function getCurrentList() {
    const q = state.search.trim().toLowerCase();
    if (state.tab === 'objective') {
      return DATA.objective.filter(item => {
        if (item.subject !== state.subject) return false;
        if (state.objType !== 'all' && item.type !== state.objType) return false;
        if (state.recentOnly && !isRecentSource(item.source)) return false;
        if (state.chapter !== 'all' && item.chapter !== state.chapter) return false;
        if (q && !(item.stem.toLowerCase().includes(q) || (item.exp || '').toLowerCase().includes(q))) return false;
        return true;
      });
    }
    if (state.tab === 'fill') {
      return DATA.fill.filter(item => {
        if (item.subject !== state.subject) return false;
        if (state.chapter !== 'all' && item.chapter !== state.chapter) return false;
        if (q && !(`${item.before}${item.answer}${item.after}`.toLowerCase().includes(q))) return false;
        return true;
      });
    }
    if (state.tab === 'essay') {
      return DATA.essays.filter(item => {
        if (item.subject !== state.subject) return false;
        // 真题大题专区 focuses on real exam essays first (or all if hotEssayOnly unchecked? Keep real exams so it's distinct from 背诵知识点!)
        if (!isRecentSource(item.source)) return false;
        if (state.hotEssayOnly && !item.hot) return false;
        if (state.chapter !== 'all' && item.chapter !== state.chapter) return false;
        if (q && !(item.title.toLowerCase().includes(q) || item.points.join('').toLowerCase().includes(q))) return false;
        return true;
      });
    }
    if (state.tab === 'wrong') {
      const sub = state.subject;
      const wSet = new Set(state.wrongIds.filter(id => id.includes(`_${sub}_`)));
      const sSet = new Set(state.starIds.filter(id => id.includes(`_${sub}_`)));
      // Keep items answered in current wrong-practice session visible until user clicks next/reset
      const sessionSet = new Set(Object.keys(state.wrongSessionAnswers).filter(id => id.includes(`_${sub}_`)));
      let targetIds;
      if (state.wrongFilter === 'wrong') {
        targetIds = new Set([...wSet, ...sessionSet]);
      } else if (state.wrongFilter === 'star') {
        targetIds = sSet;
      } else {
        targetIds = new Set([...wSet, ...sSet, ...sessionSet]);
      }
      const objs = DATA.objective.filter(x => targetIds.has(x.id)).map(x => ({ _kind: 'obj', data: x }));
      const fills = DATA.fill.filter(x => targetIds.has(x.id)).map(x => ({ _kind: 'fill', data: x }));
      const essays = DATA.essays.filter(x => targetIds.has(x.id)).map(x => ({ _kind: 'essay', data: x }));
      return [...objs, ...fills, ...essays];
    }
    return [];
  }

  function renderNotesTab() {
    const groups = getOrderedNotes(state.subject);
    const q = state.search.trim().toLowerCase();
    const allChapters = groups.map(g => g.chapter);

    const pillsHtml = `<button class="ch-pill ${state.notesChapter === 'all' ? 'active' : ''}" data-act="notesCh" data-val="all">全部章节(${allChapters.length})</button>` +
      allChapters.map(ch => {
        const shortName = ch.replace(/^第([一二三四五六七八九十]+)章\s*/, '第$1章·').slice(0, 12);
        return `<button class="ch-pill ${state.notesChapter === ch ? 'active' : ''}" data-act="notesCh" data-val="${escapeHtml(ch)}" title="${escapeHtml(ch)}">${escapeHtml(shortName)}</button>`;
      }).join('');

    const toolbarHtml = `
      <div class="notes-toolbar">
        <div class="notes-actions-row">
          <button class="pill-toggle ${state.maskMode ? 'yellow-active' : ''}" data-act="toggleMask">
            ${state.maskMode ? '🔓 显示荧光词' : '🟡 遮挡重点词自测'}
          </button>
          <button class="pill-toggle ${state.notesHotOnly ? 'active' : ''}" data-act="toggleNotesHot">🔥 仅看高频必背</button>
          <button class="pill-toggle ${state.notesFoldAll ? 'active' : ''}" data-act="toggleNotesFold">
            ${state.notesFoldAll ? '📖 全部展开背诵' : '🗂️ 仅看标题自测'}
          </button>
          <input type="text" id="notesSearchInput" class="search-input" placeholder="搜知识点关键词..." value="${escapeHtml(state.search)}" />
        </div>
        <div class="chapter-pills">${pillsHtml}</div>
      </div>
    `;

    let totalShown = 0;
    const sectionsHtml = groups.map((g, gIdx) => {
      if (state.notesChapter !== 'all' && g.chapter !== state.notesChapter) return '';
      const filtered = g.items.filter(it => {
        if (state.notesHotOnly && !it.hot) return false;
        if (q && !(it.title.toLowerCase().includes(q) || it.points.join('').toLowerCase().includes(q))) return false;
        return true;
      });
      if (!filtered.length) return '';
      totalShown += filtered.length;
      const doneCnt = filtered.filter(it => state.masteredIds.includes(it.id)).length;
      const cardsHtml = filtered.map((e, idx) => {
        const mastered = state.masteredIds.includes(e.id);
        const starred = state.starIds.includes(e.id);
        const collapsed = state.notesCollapsed[e.id] !== undefined ? state.notesCollapsed[e.id] : state.notesFoldAll;
        const ptsHtml = e.points.map(p => `<div class="essay-point">${renderRichText(p)}</div>`).join('');
        return `
          <article class="note-card ${collapsed ? 'collapsed' : ''} ${mastered ? 'is-mastered' : ''} ${state.maskMode ? 'mask-mode' : ''}">
            <div class="note-head" data-act="toggleNoteCard" data-id="${e.id}">
              <div class="note-head-left">
                <div class="note-title-line"><span class="note-idx">${gIdx + 1}.${idx + 1}</span>${escapeHtml(e.title)}</div>
                <div class="note-tags">
                  ${e.hot ? `<span class="tag tag-hot">${escapeHtml(e.hot)}</span>` : ''}
                  <span class="tag tag-source">${escapeHtml(e.source)}</span>
                </div>
              </div>
              <div class="note-head-right">
                <button class="icon-btn ${mastered ? 'mastered' : ''}" data-act="master" data-id="${e.id}">${mastered ? '✓ 已背' : '○ 打卡'}</button>
                <button class="icon-btn ${starred ? 'starred' : ''}" data-act="star" data-id="${e.id}">${starred ? '★' : '☆'}</button>
              </div>
            </div>
            <div class="note-body">
              <div class="essay-points">${ptsHtml}</div>
              ${e.tip ? `<div class="tip-box"><span>🧭</span><div><strong>助记：</strong>${escapeHtml(e.tip)}</div></div>` : ''}
            </div>
          </article>
        `;
      }).join('');

      return `
        <section class="chapter-group">
          <div class="chapter-banner">
            <div class="chapter-banner-title">${escapeHtml(g.chapter)}</div>
            <div class="chapter-banner-meta">已背 ${doneCnt} / ${filtered.length} 条</div>
          </div>
          <div class="note-list">${cardsHtml}</div>
        </section>
      `;
    }).join('');

    if (!totalShown) {
      return toolbarHtml + `<div class="empty-box"><div style="font-size:28px;margin-bottom:6px">📭</div><div>当前筛选下暂无知识点，换个章节或关键词试试</div></div>`;
    }
    return toolbarHtml + sectionsHtml;
  }

  function renderContent() {
    const container = document.getElementById('contentArea');
    const pager = document.getElementById('pagerArea');
    pager.innerHTML = '';
    pager.style.display = 'none';

    if (state.tab === 'guide') {
      container.innerHTML = renderGuideTab();
      return;
    }
    if (state.tab === 'notes') {
      container.innerHTML = renderNotesTab();
      return;
    }

    const list = getCurrentList();
    if (!list.length) {
      const wrongSwitchBar = state.tab === 'wrong' ? `
        <div class="q-progress-bar">
          <div class="quick-pills">
            <button class="pill-toggle ${state.wrongFilter === 'wrong' ? 'active' : ''}" data-act="setWrongFilter" data-val="wrong">❌ 仅刷错题</button>
            <button class="pill-toggle ${state.wrongFilter === 'star' ? 'active' : ''}" data-act="setWrongFilter" data-val="star">★ 仅看收藏</button>
            <button class="pill-toggle ${state.wrongFilter === 'all' ? 'active' : ''}" data-act="setWrongFilter" data-val="all">全部</button>
          </div>
        </div>` : '';
      container.innerHTML = wrongSwitchBar + `<div class="empty-box">
        <div style="font-size:32px;margin-bottom:8px">📭</div>
        <div>${state.tab === 'wrong'
          ? (state.wrongFilter === 'wrong' ? '太棒了！当前科目暂无错题（刷题做错后会自动收进这里，点进来即可直接重刷）' : '暂无收藏题目（点击题目右上角 ☆ 收藏后会出现在这里）')
          : '当前筛选条件下暂无题目，换个筛选条件试试吧'}</div>
      </div>`;
      return;
    }

    if (state.index < 0) state.index = 0;
    if (state.index >= list.length) state.index = list.length - 1;

    const cur = list[state.index];
    const num = state.index + 1;
    const pct = Math.round((num / list.length) * 100);

    // Compact quick-action & progress strip right above the question
    let quickPills = '';
    if (state.tab === 'objective') {
      quickPills = `
        <button class="pill-toggle ${state.studyMode === 'recite' ? 'active' : ''}" data-act="mode" data-val="${state.studyMode === 'recite' ? 'quiz' : 'recite'}">${state.studyMode === 'recite' ? '👀 背题中' : '✍️ 刷题中'}</button>
        <button class="pill-toggle ${state.recentOnly ? 'active' : ''}" data-act="toggleRecent">🔥 近两年真题</button>
        <button class="pill-toggle" data-act="resetPractice" title="清除本科目客观题答题记录，从第1题重新刷">🔄 重新刷题</button>
      `;
    } else if (state.tab === 'essay') {
      const chs = getChaptersForCurrent();
      const chQuick = `<select id="selChapterQuick" class="pill-toggle" style="max-width:155px"><option value="all">📚 全部章节(${chs.length})</option>` +
        chs.map(c => `<option value="${escapeHtml(c)}" ${state.chapter === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('') + `</select>`;
      quickPills = `
        <button class="pill-toggle ${state.maskMode ? 'yellow-active' : ''}" data-act="toggleMask">${state.maskMode ? '🔓 显示词' : '🟡 遮挡默写'}</button>
        <button class="pill-toggle ${state.hotEssayOnly ? 'active' : ''}" data-act="toggleHotEssay">🔥 高频大题</button>
        ${chQuick}
      `;
    } else if (state.tab === 'fill') {
      quickPills = `
        <button class="pill-toggle ${state.fillShowAll ? 'yellow-active' : ''}" data-act="toggleFillAll">${state.fillShowAll ? '🙈 隐藏答案' : '💡 显示答案'}</button>
        <button class="pill-toggle" data-act="resetPractice" title="清除本科目填空记录，从第1题重新练">🔄 重新练习</button>
      `;
    } else if (state.tab === 'wrong') {
      quickPills = `
        <button class="pill-toggle ${state.wrongFilter === 'wrong' ? 'active' : ''}" data-act="setWrongFilter" data-val="wrong">❌ 刷错题</button>
        <button class="pill-toggle ${state.wrongFilter === 'star' ? 'active' : ''}" data-act="setWrongFilter" data-val="star">★ 收藏</button>
        <button class="pill-toggle" data-act="resetWrongSession" title="重置本轮错题作答，再刷一遍">🔄 重刷错题</button>
      `;
    }

    const progressHtml = `
      <div class="q-progress-bar">
        <div class="progress-track-wrap">
          <div class="progress-info">
            <span>第 <strong>${num}</strong> / ${list.length} 题</span>
          </div>
          <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
        </div>
        <div class="quick-pills">${quickPills}</div>
      </div>
    `;

    // Optional jump sheet
    let sheetHtml = '';
    if (state.showSheet) {
      const cells = list.map((item, i) => {
        const raw = state.tab === 'wrong' ? item.data : item;
        const id = raw.id;
        let cls = i === state.index ? 'current' : '';
        if (state.answers[id]) {
          cls += state.answers[id].correct ? ' done-ok' : ' done-err';
        } else if (state.masteredIds.includes(id)) {
          cls += ' done-ok';
        }
        return `<button class="sheet-cell ${cls}" data-act="jumpIdx" data-val="${i}">${i + 1}</button>`;
      }).join('');
      sheetHtml = `
        <div class="sheet-panel">
          <div class="sheet-head">
            <span>点击题号快速跳转（绿=已掌握/答对 · 红=错题）</span>
            <span>共 ${list.length} 题</span>
          </div>
          <div class="sheet-grid">${cells}</div>
        </div>
      `;
    }

    let cardHtml = '';
    if (state.tab === 'objective') cardHtml = renderObjectiveCard(cur, num);
    else if (state.tab === 'fill') cardHtml = renderFillCard(cur, num);
    else if (state.tab === 'essay') cardHtml = renderEssayCard(cur, num);
    else if (cur._kind === 'obj') cardHtml = renderObjectiveCard(cur.data, num);
    else if (cur._kind === 'fill') cardHtml = renderFillCard(cur.data, num);
    else cardHtml = renderEssayCard(cur.data, num);

    container.innerHTML = progressHtml + sheetHtml + `<div class="q-list">${cardHtml}</div>`;

    pager.style.display = 'flex';
    pager.innerHTML = `<div class="dock-inner">
      <button class="nav-step-btn" data-act="step" data-val="-1" ${state.index <= 0 ? 'disabled' : ''}>← 上一题</button>
      <button class="pager-counter" data-act="toggleSheet" title="点击展开题号速览">📋 <strong>${num}</strong> / ${list.length}</button>
      <button class="nav-step-btn next-primary" data-act="step" data-val="1" ${state.index >= list.length - 1 ? 'disabled' : ''}>下一题 →</button>
    </div>`;
  }

  function renderAll() {
    applyAppearance();
    document.querySelectorAll('.subject-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.subject === state.subject);
    });
    document.querySelectorAll('.nav-tab').forEach(t => {
      t.classList.toggle('active', t.dataset.tab === state.tab);
    });
    updateStats();
    renderToolbar();
    renderContent();
  }

  // Event delegation
  document.addEventListener('click', (e) => {
    // Click yellow highlight in mask mode to reveal/hide
    const mark = e.target.closest('mark.hl-yellow');
    if (mark && mark.closest('.mask-mode')) {
      mark.classList.toggle('revealed');
      return;
    }

    const subBtn = e.target.closest('.subject-btn');
    if (subBtn) {
      state.subject = subBtn.dataset.subject;
      state.chapter = 'all';
      state.notesChapter = 'all';
      state.index = 0;
      state.showSheet = false;
      saveState();
      renderAll();
      return;
    }

    const tabBtn = e.target.closest('.nav-tab');
    if (tabBtn) {
      state.tab = tabBtn.dataset.tab;
      state.chapter = 'all';
      state.index = 0;
      state.showSheet = false;
      if (state.tab === 'wrong') {
        // Fresh interactive practice session every time you enter 错题本!
        state.wrongSessionAnswers = {};
        if (window._multiTemp) window._multiTemp = {};
        const sub = state.subject;
        const hasWrong = state.wrongIds.some(id => id.includes(`_${sub}_`));
        state.wrongFilter = hasWrong ? 'wrong' : 'star';
      }
      renderAll();
      return;
    }

    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    const id = btn.dataset.id;

    if (act === 'theme') {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      saveState();
      applyAppearance();
    } else if (act === 'toggleDrawer') {
      state.drawerOpen = !state.drawerOpen;
      applyAppearance();
    } else if (act === 'mode') {
      state.studyMode = btn.dataset.val;
      saveState();
      renderAll();
    } else if (act === 'toggleRecent') {
      state.recentOnly = !state.recentOnly;
      state.index = 0;
      renderAll();
    } else if (act === 'toggleHotEssay') {
      state.hotEssayOnly = !state.hotEssayOnly;
      state.index = 0;
      renderAll();
    } else if (act === 'toggleMask') {
      state.maskMode = !state.maskMode;
      renderAll();
    } else if (act === 'toggleNotesHot') {
      state.notesHotOnly = !state.notesHotOnly;
      renderContent();
    } else if (act === 'toggleNotesFold') {
      state.notesFoldAll = !state.notesFoldAll;
      state.notesCollapsed = {};
      renderContent();
    } else if (act === 'notesCh') {
      state.notesChapter = btn.dataset.val;
      renderContent();
    } else if (act === 'toggleNoteCard') {
      if (e.target.closest('button')) return;
      const cur = state.notesCollapsed[id] !== undefined ? state.notesCollapsed[id] : state.notesFoldAll;
      state.notesCollapsed[id] = !cur;
      renderContent();
    } else if (act === 'toggleFillAll') {
      state.fillShowAll = !state.fillShowAll;
      renderAll();
    } else if (act === 'pickSingle') {
      if (btn.classList.contains('locked')) return;
      const q = DATA.objective.find(x => x.id === id);
      if (!q) return;
      const key = btn.dataset.key;
      const correct = key === q.answer;
      state.answers[id] = { chosen: key, correct };
      if (state.tab === 'wrong') state.wrongSessionAnswers[id] = { chosen: key, correct };
      if (!correct && !state.wrongIds.includes(id)) state.wrongIds.push(id);
      if (correct) state.wrongIds = state.wrongIds.filter(x => x !== id);
      saveState();
      updateStats();
      renderContent();
    } else if (act === 'toggleMulti') {
      if (btn.classList.contains('locked')) return;
      window._multiTemp = window._multiTemp || {};
      const arr = window._multiTemp[id] || [];
      const key = btn.dataset.key;
      const idx = arr.indexOf(key);
      if (idx >= 0) arr.splice(idx, 1); else arr.push(key);
      window._multiTemp[id] = arr;
      renderContent();
    } else if (act === 'submitMulti') {
      const q = DATA.objective.find(x => x.id === id);
      const arr = (window._multiTemp && window._multiTemp[id]) || [];
      if (!q || !arr.length) return;
      const chosen = [...arr].sort().join('');
      const correct = chosen === q.answer;
      state.answers[id] = { chosen, correct };
      if (state.tab === 'wrong') state.wrongSessionAnswers[id] = { chosen, correct };
      if (!correct && !state.wrongIds.includes(id)) state.wrongIds.push(id);
      if (correct) state.wrongIds = state.wrongIds.filter(x => x !== id);
      saveState();
      updateStats();
      renderContent();
    } else if (act === 'redoObj') {
      delete state.answers[id];
      delete state.wrongSessionAnswers[id];
      if (window._multiTemp) delete window._multiTemp[id];
      saveState();
      updateStats();
      renderContent();
    } else if (act === 'checkFill') {
      const q = DATA.fill.find(x => x.id === id);
      const input = document.getElementById('in_' + id);
      if (!q || !input) return;
      const clean = s => s.replace(/[\s，,。、；;“”"']/g, '').trim();
      const userVal = input.value.trim();
      const correct = clean(userVal) === clean(q.answer);
      state.answers[id] = { chosen: userVal, correct };
      if (state.tab === 'wrong') state.wrongSessionAnswers[id] = { chosen: userVal, correct };
      if (!correct && !state.wrongIds.includes(id)) state.wrongIds.push(id);
      if (correct) state.wrongIds = state.wrongIds.filter(x => x !== id);
      saveState();
      updateStats();
      renderContent();
    } else if (act === 'resetPractice') {
      const subName = state.subject === 'mayuan' ? '马原' : '毛概';
      const kindPrefix = state.tab === 'fill' ? `fill_${state.subject}_` : `obj_${state.subject}_`;
      const kindLabel = state.tab === 'fill' ? '填空题' : '客观题';
      if (!confirm(`确定清除「${subName} · ${kindLabel}」的所有已做记录，从第 1 题重新刷吗？（你的收藏和背诵打卡不会丢失）`)) return;
      Object.keys(state.answers).forEach(k => {
        if (k.startsWith(kindPrefix)) delete state.answers[k];
      });
      if (window._multiTemp) window._multiTemp = {};
      state.index = 0;
      state.showSheet = false;
      saveState();
      renderAll();
    } else if (act === 'setWrongFilter') {
      state.wrongFilter = btn.dataset.val;
      state.wrongSessionAnswers = {};
      state.index = 0;
      renderAll();
    } else if (act === 'resetWrongSession') {
      state.wrongSessionAnswers = {};
      if (window._multiTemp) window._multiTemp = {};
      state.index = 0;
      renderAll();
    } else if (act === 'hintFill') {
      const q = DATA.fill.find(x => x.id === id);
      const input = document.getElementById('in_' + id);
      if (q && input) {
        input.value = q.hint || q.answer.slice(0, 1);
        input.focus();
      }
    } else if (act === 'revealFill') {
      const q = DATA.fill.find(x => x.id === id);
      if (!q) return;
      state.answers[id] = { chosen: q.answer, correct: true };
      saveState();
      renderContent();
    } else if (act === 'star') {
      if (state.starIds.includes(id)) state.starIds = state.starIds.filter(x => x !== id);
      else state.starIds.push(id);
      saveState();
      updateStats();
      renderContent();
    } else if (act === 'master') {
      if (state.masteredIds.includes(id)) state.masteredIds = state.masteredIds.filter(x => x !== id);
      else state.masteredIds.push(id);
      saveState();
      updateStats();
      renderContent();
    } else if (act === 'clearWrong') {
      const sub = state.subject;
      state.wrongIds = state.wrongIds.filter(x => !x.includes(`_${sub}_`));
      saveState();
      renderAll();
    } else if (act === 'step') {
      const delta = parseInt(btn.dataset.val, 10);
      const list = getCurrentList();
      const next = state.index + delta;
      if (next >= 0 && next < list.length) {
        state.index = next;
        renderContent();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } else if (act === 'toggleSheet') {
      state.showSheet = !state.showSheet;
      renderContent();
    } else if (act === 'jumpIdx') {
      const target = parseInt(btn.dataset.val, 10);
      if (!isNaN(target)) {
        state.index = target;
        state.showSheet = false;
        renderContent();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  });

  document.addEventListener('change', (e) => {
    if (e.target.id === 'selObjType') {
      state.objType = e.target.value;
      state.index = 0;
      renderContent();
    } else if (e.target.id === 'selChapter' || e.target.id === 'selChapterQuick') {
      state.chapter = e.target.value;
      state.index = 0;
      renderAll();
    } else if (e.target.id === 'fontSelect') {
      state.font = e.target.value;
      saveState();
      applyAppearance();
    }
  });

  document.addEventListener('input', (e) => {
    if (e.target.id === 'searchInput') {
      state.search = e.target.value;
      state.index = 0;
      renderContent();
    } else if (e.target.id === 'notesSearchInput') {
      state.search = e.target.value;
      renderContent();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches('.fill-input')) {
      const id = e.target.dataset.fillId;
      const btn = document.querySelector(`[data-act="checkFill"][data-id="${id}"]`);
      if (btn) btn.click();
      return;
    }
    if (e.target.matches('input, textarea, select')) return;
    if (state.tab === 'guide') return;
    if (e.key === 'ArrowLeft') {
      const prevBtn = document.querySelector('[data-act="step"][data-val="-1"]');
      if (prevBtn && !prevBtn.disabled) prevBtn.click();
    } else if (e.key === 'ArrowRight') {
      const nextBtn = document.querySelector('[data-act="step"][data-val="1"]');
      if (nextBtn && !nextBtn.disabled) nextBtn.click();
    }
  });

  // Touch swipe left/right on mobile to switch questions
  let touchStartX = 0, touchStartY = 0;
  document.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  }, { passive: true });
  document.addEventListener('touchend', (e) => {
    if (!touchStartX || state.tab === 'guide') return;
    if (e.target.closest('.nav-tabs, .sheet-grid, input, select')) return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = e.changedTouches[0].clientY - touchStartY;
    touchStartX = 0;
    if (Math.abs(dx) > 65 && Math.abs(dx) > Math.abs(dy) * 1.6) {
      const dir = dx < 0 ? '1' : '-1';
      const btn = document.querySelector(`[data-act="step"][data-val="${dir}"]`);
      if (btn && !btn.disabled) btn.click();
    }
  }, { passive: true });

  // Floating back-to-top button
  const fabTop = document.getElementById('fabTop');
  if (fabTop) {
    window.addEventListener('scroll', () => {
      fabTop.classList.toggle('show', window.scrollY > 360);
    }, { passive: true });
    fabTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  }

  renderAll();
})();
