/* ──────────────────────────────────────────────────────────────
   The Cat Cafe · scorecard.js
   The result screens, drawn with d3 in the café's hand-drawn style.

   Scorecard.showVisit(…)  after each adoption: how the visitor's
                           happiness was made, need by need
   Scorecard.showDay(…)    after the 5th visitor: the whole day at a glance

   Both open a stitched paper panel over the scene and resolve when the
   player clicks the button at the bottom.

   THE HAND-DRAWN LOOK
   · ink lines are paths with a little seeded wobble (rough* helpers), so
     they look drawn by hand but stay perfectly still
   · fills use the #sc-wash SVG filter in index.html: bleeding edges and
     blotchy pigment, like watercolour
   · the 4 need colours passed the dataviz palette checks (colour-blind
     separation, lightness, chroma) against the cream paper; every mark
     also has an ink outline and a text label, so colour is never the
     only clue
   Motion is kept small: the bar segments fill once, left to right, and
   nothing moves at all with "reduce motion" switched on.
   ────────────────────────────────────────────────────────────── */

const Scorecard = (() => {
  const INK = '#4A2F29', INK_SOFT = '#6B4A3E', RED_INK = '#A5554F', PAPER = '#FFF9F1';
  const NEED_COLOURS = ['#D9773F', '#4F86C0', '#D1A23A', '#9C5C9E'];   // terracotta, cornflower, honey, plum
  const BONUS_COLOUR = '#8DB387';                                     // sage, with hatching
  const JAR_COLOUR = '#E39A6F';
  const WEIGHT_WORDS = { 1: 'nice to have', 2: 'important', 3: 'essential' };
  const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const STAR_BANDS = Match.STAR_BANDS;        // [40, 62, 78, 90]

  /* ───────────── wobbly ink ───────────── */
  // A small seeded random, so every redraw wobbles the same way.
  function rng(seed) {
    let s = seed >>> 0 || 1;
    return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  }
  const smooth = d3.line().curve(d3.curveCatmullRom.alpha(0.5));
  const smoothClosed = d3.line().curve(d3.curveCatmullRomClosed.alpha(0.5));

  // A line from a to b that wanders by up to `amp` pixels.
  function roughLine(x1, y1, x2, y2, seed = 1, amp = 1.1) {
    const r = rng(seed), len = Math.hypot(x2 - x1, y2 - y1);
    const n = Math.max(2, Math.round(len / 28));
    const nx = -(y2 - y1) / (len || 1), ny = (x2 - x1) / (len || 1);
    const pts = d3.range(n + 1).map(i => {
      const t = i / n, j = (i === 0 || i === n) ? 0.3 : 1;
      const off = (r() - 0.5) * 2 * amp * j;
      return [x1 + (x2 - x1) * t + nx * off, y1 + (y2 - y1) * t + ny * off];
    });
    return smooth(pts);
  }

  // A rounded box with slightly uneven sides.
  function roughRect(x, y, w, h, seed = 1, rad = 8, amp = 1.2) {
    const r = rng(seed), j = () => (r() - 0.5) * 2 * amp;
    rad = Math.min(rad, w / 2, h / 2);
    const pts = [];
    const corner = (cx, cy, a0) => {
      for (let k = 0; k <= 2; k++) {
        const a = a0 + (k / 2) * Math.PI / 2;
        pts.push([cx + Math.cos(a) * rad + j() * 0.4, cy + Math.sin(a) * rad + j() * 0.4]);
      }
    };
    const side = (xa, ya, xb, yb) => {
      const n = Math.max(1, Math.round(Math.hypot(xb - xa, yb - ya) / 40));
      for (let k = 1; k < n; k++) pts.push([xa + (xb - xa) * k / n + j(), ya + (yb - ya) * k / n + j()]);
    };
    corner(x + w - rad, y + rad, -Math.PI / 2); side(x + w, y + rad, x + w, y + h - rad);
    corner(x + w - rad, y + h - rad, 0);        side(x + w - rad, y + h, x + rad, y + h);
    corner(x + rad, y + h - rad, Math.PI / 2);  side(x, y + h - rad, x, y + rad);
    corner(x + rad, y + rad, Math.PI);          side(x + rad, y, x + w - rad, y);
    return smoothClosed(pts);
  }

  // A circle that isn't quite round.
  function roughCircle(cx, cy, rad, seed = 1, amp = 0.9) {
    const r = rng(seed), n = 9;
    return smoothClosed(d3.range(n).map(i => {
      const a = (i / n) * Math.PI * 2, rr = rad + (r() - 0.5) * 2 * amp;
      return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr];
    }));
  }

  /* ───────────── the panel ───────────── */
  const el = {
    overlay: document.getElementById('sc-overlay'),
    panel: document.getElementById('scorecard'),
    body: document.getElementById('sc-body'),
    btn: document.getElementById('sc-btn'),
    tip: document.getElementById('sc-tip')
  };

  function open(buttonLabel) {
    return new Promise(resolve => {
      el.btn.textContent = buttonLabel;
      el.overlay.hidden = false;
      el.panel.scrollTop = 0;
      el.btn.onclick = () => { el.overlay.hidden = true; hideTip(); resolve(); };
      setTimeout(() => el.btn.focus({ preventScroll: true }), 50);
    });
  }

  // Hover (or focus) a mark to see its numbers.
  function tip(sel, html) {
    sel.attr('tabindex', 0)
      .on('mouseenter focus', function (e, d) { showTip(this, html(d)); })
      .on('mouseleave blur', hideTip);
  }
  function showTip(node, html) {
    el.tip.innerHTML = html;
    el.tip.hidden = false;
    const box = node.getBoundingClientRect(), pb = el.panel.getBoundingClientRect();
    const w = el.tip.offsetWidth;
    const x = Math.min(Math.max(box.left + box.width / 2 - pb.left - w / 2, 8), pb.width - w - 8);
    el.tip.style.left = x + 'px';
    el.tip.style.top = (box.top - pb.top + el.panel.scrollTop - el.tip.offsetHeight - 8) + 'px';
  }
  function hideTip() { el.tip.hidden = true; }

  const fmt = n => Math.round(n);
  const starText = n => '★'.repeat(n) + '☆'.repeat(5 - n);
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

  function svgEl(parent, w, h, label) {
    return d3.select(parent).append('svg')
      .attr('viewBox', `0 0 ${w} ${h}`)
      .attr('class', 'sc-svg')
      .attr('role', 'img')
      .attr('aria-label', label);
  }

  // An sr-only table with the same numbers, for screen readers.
  function table(parent, caption, head, rows) {
    const t = d3.select(parent).append('table').attr('class', 'sr-only');
    t.append('caption').text(caption);
    t.append('tr').selectAll('th').data(head).join('th').text(d => d);
    t.selectAll('tr.r').data(rows).join('tr').attr('class', 'r')
      .selectAll('td').data(d => d).join('td').text(d => d);
  }

  /* ───────────── after each visit ─────────────
     v = { customer, breed, catName, happiness, score, raw, stars, needs, shared } */
  function showVisit(v) {
    const c = v.customer, needs = v.needs;
    const capped = needs.some(n => n.broken) && v.raw > Match.DEAL_BREAKER_CAP;
    el.body.replaceChildren();

    const head = d3.select(el.body).append('header').attr('class', 'sc-head');
    head.append('p').attr('class', 'kicker').text(`Visit ${game.visit} of ${VISITS_PER_DAY}`);
    head.append('h2').attr('id', 'sc-title').text(`${c.name} & ${v.catName} the ${v.breed.name}`);
    const score = head.append('p').attr('class', 'sc-score');
    score.append('span').attr('class', 'stars').attr('aria-label', `${v.stars} out of 5 stars`).text(starText(v.stars));
    score.append('span').attr('class', 'sc-pct').text(`${v.happiness}% happy`);

    drawNeeds(el.body, v, capped);
    drawJar(el.body, v, capped);

    table(el.body, `How ${c.name}'s needs were met`,
      ['Need', 'Wanted (1–5)', `${v.catName} (1–5)`, 'Matters', 'Points'],
      needs.map(n => [TRAITS[n.trait].label, n.wanted, n.offered,
        WEIGHT_WORDS[n.weight] + (n.dealBreaker ? ', deal-breaker' + (n.broken ? ' (missed)' : '') : ''),
        `${fmt(n.points)} of ${fmt(n.share)}`]));

    return open(game.visit < VISITS_PER_DAY ? 'Next visitor ▸' : 'Close up for the day ▸');
  }

  // Need by need: what the visitor wanted (ink ring) and what the cat is like (watercolour dot).
  function drawNeeds(parent, v, capped) {
    const sec = d3.select(parent).append('section').attr('class', 'sc-sec');
    sec.append('h3').text('Need by need');
    const legend = sec.append('p').attr('class', 'sc-legend');
    legend.html(`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${roughCircle(12, 12, 9, 3)}" fill="none" stroke="${INK}" stroke-width="2" stroke-dasharray="4 3"/></svg> what ${v.customer.name} wanted
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${roughCircle(12, 12, 7.5, 5)}" fill="${NEED_COLOURS[0]}" stroke="${INK}" stroke-width="1.8"/></svg> what ${v.catName} is like`);

    const W = 640, rowH = 76, top = 26, H = top + v.needs.length * rowH;
    const svg = svgEl(sec.node(), W, H, `${v.customer.name}'s needs compared with ${v.catName}`);
    const x = d3.scaleLinear([1, 5], [222, 492]);

    // the 1–5 scale across the top
    svg.append('g').selectAll('text').data([1, 2, 3, 4, 5]).join('text')
      .attr('class', 'sc-tick').attr('x', d => x(d)).attr('y', 14).attr('text-anchor', 'middle').text(d => d);
    svg.append('text').attr('class', 'sc-tick').attr('x', 620).attr('y', 14).attr('text-anchor', 'end').text('points');

    const row = svg.selectAll('g.row').data(v.needs).join('g')
      .attr('class', 'row').attr('transform', (d, i) => `translate(0, ${top + i * rowH})`);

    // a faint stitched line between rows
    row.filter((d, i) => i > 0).append('path')
      .attr('d', (d, i) => roughLine(8, 0, W - 8, 0, 40 + i, 0.6))
      .attr('stroke', INK_SOFT).attr('stroke-opacity', 0.25).attr('stroke-dasharray', '5 5').attr('fill', 'none');

    // label: the need, how much it matters, deal-breaker badge
    row.append('text').attr('class', 'sc-need').attr('x', 10).attr('y', 30).text(d => TRAITS[d.trait].label);
    row.append('path').attr('d', (d, i) => roughCircle(0, 0, 5, 60 + i, 0.5))
      .attr('fill', (d, i) => NEED_COLOURS[i])
      .attr('stroke', INK).attr('stroke-width', 1.4).attr('filter', 'url(#sc-wash)')
      .attr('transform', 'translate(-1, 24)');
    row.append('text').attr('class', 'sc-sub').attr('x', 8).attr('y', 52)
      .text(d => WEIGHT_WORDS[d.weight] + (d.dealBreaker ? ' · deal-breaker' : ''));

    // the track, with the plain-words ends underneath
    row.append('path').attr('d', (d, i) => roughLine(x(1), 26, x(5), 26, 10 + i))
      .attr('stroke', INK).attr('stroke-width', 2).attr('stroke-linecap', 'round').attr('fill', 'none');
    row.append('g').selectAll('path').data([1, 2, 3, 4, 5]).join('path')
      .attr('d', (k, i) => roughLine(x(k), 21, x(k), 31, 20 + k, 0.4))
      .attr('stroke', INK).attr('stroke-width', 1.6).attr('stroke-linecap', 'round');
    row.append('text').attr('class', 'sc-end').attr('x', x(1)).attr('y', 54).text(d => TRAITS[d.trait].low);
    row.append('text').attr('class', 'sc-end').attr('x', x(5)).attr('y', 54).attr('text-anchor', 'end').text(d => TRAITS[d.trait].high);

    // the gap between wanted and offered
    row.filter(d => d.offered !== d.wanted).append('path')
      .attr('d', (d, i) => roughLine(x(d.wanted), 26, x(d.offered), 26, 30 + i, 0.5))
      .attr('stroke', d => d.broken ? RED_INK : INK_SOFT).attr('stroke-width', 5).attr('stroke-opacity', 0.35)
      .attr('stroke-linecap', 'round').attr('fill', 'none');

    // offered: a watercolour dot in the need's colour (on a paper disc, so the ticks don't show through)
    row.append('circle').attr('cx', d => x(d.offered)).attr('cy', 26).attr('r', 8.5).attr('fill', PAPER);
    row.append('path').attr('class', 'sc-dot')
      .attr('d', (d, i) => roughCircle(x(d.offered), 26, 8.5, 70 + i))
      .attr('fill', (d, i) => NEED_COLOURS[i]).attr('filter', 'url(#sc-wash)');
    row.append('path')
      .attr('d', (d, i) => roughCircle(x(d.offered), 26, 8.5, 70 + i))
      .attr('fill', 'none').attr('stroke', INK).attr('stroke-width', 1.8);

    // wanted: a dashed ink ring
    row.append('path')
      .attr('d', (d, i) => roughCircle(x(d.wanted), 26, 13, 80 + i))
      .attr('fill', 'none').attr('stroke', d => d.broken ? RED_INK : INK).attr('stroke-width', 2.2).attr('stroke-dasharray', '5 3.5');

    // a little note when it's spot on, a stamp when a deal-breaker is missed
    row.filter(d => d.offered === d.wanted).append('text').attr('class', 'sc-note')
      .attr('x', d => x(d.wanted)).attr('y', 6).attr('text-anchor', 'middle').text('spot on!');
    row.filter(d => d.broken).append('text').attr('class', 'sc-note sc-miss')
      .attr('x', d => (x(d.wanted) + x(d.offered)) / 2).attr('y', 6).attr('text-anchor', 'middle').text('deal-breaker missed');

    // points this need added, out of its share
    row.append('text').attr('class', 'sc-pts').attr('x', 620).attr('y', 32).attr('text-anchor', 'end')
      .text(d => fmt(d.points));
    row.append('text').attr('class', 'sc-sub').attr('x', 620).attr('y', 52).attr('text-anchor', 'end')
      .text(d => `of ${fmt(d.share)}`);

    // an invisible hit area over each row for the tooltip
    tip(row.append('rect').attr('class', 'sc-hit').attr('x', 0).attr('y', 0).attr('width', W).attr('height', rowH)
          .attr('aria-label', d => `${TRAITS[d.trait].label}: wanted ${d.wanted}, ${v.catName} is ${d.offered}`),
      d => {
        const t = TRAITS[d.trait];
        const off = Math.abs(d.offered - d.wanted);
        return `<b>${t.label}</b><br>${v.customer.name} wanted ${d.wanted} (${d.wanted <= 2 ? t.low : d.wanted >= 4 ? t.high : 'somewhere in between'}).<br>
          ${v.catName} is ${d.offered}: ${off === 0 ? 'spot on' : off + (off === 1 ? ' step' : ' steps') + ' off'}, so ${fmt(d.closeness * 100)}% close.<br>
          ${cap(WEIGHT_WORDS[d.weight])} (weight ${d.weight}), worth up to ${fmt(d.share)} points: adds ${fmt(d.points)}.` +
          (d.broken ? `<br><span class="sc-miss">A missed deal-breaker caps the score at ${Match.DEAL_BREAKER_CAP} and the stars at 2.</span>` : '');
      });
  }

  // How it adds up: each need fills its share of a long jar; the star bands sit underneath.
  function drawJar(parent, v, capped) {
    const sec = d3.select(parent).append('section').attr('class', 'sc-sec');
    sec.append('h3').text('How the happiness adds up');

    const W = 640, H = 128, y0 = 30, bh = 38;
    const x = d3.scaleLinear([0, 100], [14, 626]);
    const svg = svgEl(sec.node(), W, H, `${v.happiness}% happy, ${v.stars} stars`);

    // star bands behind the jar
    const edges = [0, ...STAR_BANDS, 100];
    const bands = d3.range(5).map(i => ({ from: edges[i], to: edges[i + 1], stars: i + 1 }));
    svg.append('g').selectAll('rect').data(bands).join('rect')
      .attr('x', d => x(d.from)).attr('width', d => x(d.to) - x(d.from)).attr('y', y0 - 6).attr('height', bh + 12)
      .attr('fill', (d, i) => i % 2 ? '#F6E4C8' : PAPER).attr('opacity', 0.9);
    svg.append('g').selectAll('text').data(bands).join('text')
      .attr('class', d => 'sc-band' + (d.stars === v.stars ? ' on' : ''))
      .attr('x', d => (x(d.from) + x(d.to)) / 2).attr('y', 16).attr('text-anchor', 'middle')
      .text(d => d.stars + '★');
    svg.append('g').selectAll('path').data(STAR_BANDS).join('path')
      .attr('d', (b, i) => roughLine(x(b), y0 - 8, x(b), y0 + bh + 8, 90 + i, 0.5))
      .attr('stroke', INK_SOFT).attr('stroke-opacity', 0.45).attr('stroke-dasharray', '3 4').attr('fill', 'none');

    // the segments: one per need, then the temperament bonus
    let at = 0;
    const segs = v.needs.map((n, i) => {
      const s = { kind: 'need', n, i, from: at, to: at + n.points, colour: NEED_COLOURS[i] };
      at += n.points;
      return s;
    });
    const bonus = v.shared.length * Match.TEMPERAMENT_BONUS;
    const base = capped ? Match.DEAL_BREAKER_CAP : v.score;
    if (bonus) segs.push({ kind: 'bonus', from: base, to: Math.min(100, base + bonus), colour: BONUS_COLOUR });

    const g = svg.append('g');
    const seg = g.selectAll('g.seg').data(segs).join('g').attr('class', 'seg');
    // beyond the deal-breaker cap the need segments fade: those points don't count
    seg.append('rect')
      .attr('x', d => x(d.from) + 1).attr('y', y0 + 3).attr('height', bh - 6)
      .attr('width', 0)
      .attr('fill', d => d.kind === 'bonus' ? 'url(#sc-hatch)' : d.colour)
      .attr('opacity', d => capped && d.kind === 'need' && d.from >= Match.DEAL_BREAKER_CAP ? 0.25 : 0.9)
      .attr('filter', 'url(#sc-wash)')
      .transition().duration(REDUCED ? 0 : 420).delay((d, i) => REDUCED ? 0 : 150 + i * 260).ease(d3.easeCubicOut)
      .attr('width', d => Math.max(0, x(d.to) - x(d.from) - 2));
    if (capped) {
      // the part of a segment that straddles the cap: fade only what's past it
      const over = segs.filter(d => d.kind === 'need' && d.from < Match.DEAL_BREAKER_CAP && d.to > Match.DEAL_BREAKER_CAP);
      g.selectAll('rect.over').data(over).join('rect').attr('class', 'over')
        .attr('x', x(Match.DEAL_BREAKER_CAP)).attr('y', y0 + 2).attr('height', bh - 4)
        .attr('width', d => x(d.to) - x(Match.DEAL_BREAKER_CAP)).attr('fill', PAPER).attr('opacity', 0.7);
    }

    // the jar outline on top
    svg.append('path').attr('d', roughRect(x(0) - 2, y0, x(100) - x(0) + 4, bh, 7, 12))
      .attr('fill', 'none').attr('stroke', INK).attr('stroke-width', 2.6);

    // the deal-breaker cap
    if (capped) {
      svg.append('path').attr('d', roughLine(x(Match.DEAL_BREAKER_CAP), y0 - 10, x(Match.DEAL_BREAKER_CAP), y0 + bh + 10, 9, 0.4))
        .attr('stroke', RED_INK).attr('stroke-width', 2.4).attr('stroke-dasharray', '6 4').attr('fill', 'none');
    }

    // the final mark: a little pin at the happiness
    const hx = x(v.happiness);
    svg.append('path').attr('d', `M${hx - 7},${y0 + bh + 18} L${hx},${y0 + bh + 6} L${hx + 7},${y0 + bh + 18} Z`)
      .attr('fill', '#F3D9CF').attr('stroke', INK).attr('stroke-width', 2).attr('stroke-linejoin', 'round');
    svg.append('text').attr('class', 'sc-final')
      .attr('x', Math.min(Math.max(hx, 60), W - 60)).attr('y', y0 + bh + 40).attr('text-anchor', 'middle')
      .text(`${v.happiness}% happy`);

    tip(seg.append('rect').attr('class', 'sc-hit').attr('x', d => x(d.from)).attr('width', d => Math.max(6, x(d.to) - x(d.from)))
          .attr('y', y0).attr('height', bh)
          .attr('aria-label', d => d.kind === 'bonus' ? `temperament bonus ${bonus}` : `${TRAITS[d.n.trait].label} ${fmt(d.n.points)} points`),
      d => d.kind === 'bonus'
        ? `<b>Temperament bonus +${bonus}</b><br>${v.catName} is ${v.shared.map(w => w.toLowerCase()).join(' and ')}, just as ${v.customer.name} hoped (+${Match.TEMPERAMENT_BONUS} each).`
        : `<b>${TRAITS[d.n.trait].label}</b>: ${fmt(d.n.points)} of ${fmt(d.n.share)} points` +
          (capped && d.to > Match.DEAL_BREAKER_CAP ? `<br>Points past the cap don't count.` : ''));

    // the recipe, in words
    const words = [];
    words.push(`The needs add up to <b>${fmt(v.raw)}</b>.`);
    if (capped) words.push(`A missed deal-breaker caps that at <b class="sc-miss">${Match.DEAL_BREAKER_CAP}</b>.`);
    if (bonus) words.push(`${v.catName} shares ${v.shared.length === 1 ? 'a temperament word' : v.shared.length + ' temperament words'} with what ${v.customer.name} hoped for (${v.shared.map(w => w.toLowerCase()).join(', ')}): <b>+${bonus}</b>` +
      (base + bonus > 100 ? ', though happiness tops out at 100.' : '.'));
    words.push(`<b>${v.happiness}%</b> lands in the ${v.stars}★ band` + (needs_broken(v) && v.stars === 2 && v.happiness >= STAR_BANDS[1] ? ' (a missed deal-breaker allows 2★ at most).' : '.'));
    sec.append('p').attr('class', 'sc-recipe').html(words.join(' '));
  }
  const needs_broken = v => v.needs.some(n => n.broken);

  /* ───────────── end of the day ─────────────
     visits = game.results, each with customer, catName, breedName, happiness, stars, role */
  function showDay(visits, day) {
    el.body.replaceChildren();
    const avg = d3.mean(visits, d => d.stars) || 0;
    const avgHappy = d3.mean(visits, d => d.happiness) || 0;
    const bestPicks = visits.filter(d => d.role === 'best').length;

    const head = d3.select(el.body).append('header').attr('class', 'sc-head');
    head.append('p').attr('class', 'kicker').text(`Day ${day} · closing time`);
    head.append('h2').attr('id', 'sc-title').text('How did the café do today?');
    const score = head.append('p').attr('class', 'sc-score');
    score.append('span').attr('class', 'stars').attr('aria-label', `café rating ${avg.toFixed(1)} out of 5 stars`).text(starText(Math.round(avg)));
    score.append('span').attr('class', 'sc-pct').text(`${avg.toFixed(1)} stars on average`);
    head.append('p').attr('class', 'sc-recipe sc-center')
      .html(`Visitors were <b>${fmt(avgHappy)}%</b> happy on average, and you found the very best match for <b>${bestPicks} of ${visits.length}</b>.`);

    const sec = d3.select(el.body).append('section').attr('class', 'sc-sec');
    sec.append('h3').text('Happiness, visit by visit');

    const W = 640, H = 330, y0 = 64, y1 = 244;
    const span = Math.min(570, visits.length * 114);           // jars keep their size on a short day
    const x = d3.scaleBand(d3.range(visits.length), [345 - span / 2, 345 + span / 2]).padding(0.34);
    const y = d3.scaleLinear([0, 100], [y1, y0]);
    const svg = svgEl(sec.node(), W, H, 'Happiness for each visit today');

    // star band lines, labelled on the left
    svg.append('g').selectAll('path').data(STAR_BANDS).join('path')
      .attr('d', (b, i) => roughLine(56, y(b), 630, y(b), 100 + i, 0.6))
      .attr('stroke', INK_SOFT).attr('stroke-opacity', 0.4).attr('stroke-dasharray', '3 5').attr('fill', 'none');
    svg.append('g').selectAll('text').data(STAR_BANDS).join('text')
      .attr('class', 'sc-band').attr('x', 48).attr('y', b => y(b) + 5).attr('text-anchor', 'end')
      .text((b, i) => (i + 2) + '★');
    svg.append('path').attr('d', roughLine(56, y1, 630, y1, 7, 0.8))
      .attr('stroke', INK).attr('stroke-width', 2.2).attr('fill', 'none');

    const col = svg.selectAll('g.col').data(visits).join('g').attr('class', 'col')
      .attr('transform', (d, i) => `translate(${x(i)}, 0)`);
    const bw = x.bandwidth();

    // jars filled to the visitor's happiness
    col.append('rect')
      .attr('x', 3).attr('width', bw - 6).attr('y', y1).attr('height', 0)
      .attr('fill', d => d.stars <= 2 ? '#E8A39B' : JAR_COLOUR).attr('filter', 'url(#sc-wash)').attr('opacity', 0.9)
      .transition().duration(REDUCED ? 0 : 500).delay((d, i) => REDUCED ? 0 : 150 + i * 160).ease(d3.easeCubicOut)
      .attr('y', d => y(d.happiness)).attr('height', d => y1 - y(d.happiness));
    col.append('path').attr('d', (d, i) => roughRect(0, y(100) - 4, bw, y1 - y(100) + 4, 200 + i, 10))
      .attr('fill', 'none').attr('stroke', INK).attr('stroke-width', 2.4);
    col.append('text').attr('class', 'sc-pts').attr('x', bw / 2).attr('y', y0 - 14)
      .attr('text-anchor', 'middle').text(d => d.happiness + '%');
    col.append('text').attr('class', 'sc-colstars').attr('x', bw / 2).attr('y', y0 - 42).attr('text-anchor', 'middle')
      .text(d => starText(d.stars));

    // who, and which cat
    col.append('text').attr('class', 'sc-need').attr('x', bw / 2).attr('y', y1 + 26).attr('text-anchor', 'middle')
      .text(d => CUSTOMERS_BY_ID[d.customer].name);
    col.append('text').attr('class', 'sc-sub').attr('x', bw / 2).attr('y', y1 + 46).attr('text-anchor', 'middle')
      .text(d => '& ' + d.catName);
    col.append('text').attr('class', d => 'sc-role' + (d.role === 'best' ? ' best' : d.role === 'bad' ? ' sc-miss' : ''))
      .attr('x', bw / 2).attr('y', y1 + 70).attr('text-anchor', 'middle')
      .text(d => d.role === 'best' ? '✓ best match' : d.role === 'bad' ? 'missed a must' : 'a fair pick');

    tip(col.append('rect').attr('class', 'sc-hit').attr('x', 0).attr('y', y0 - 60).attr('width', bw).attr('height', H - y0 + 60)
          .attr('aria-label', d => `${CUSTOMERS_BY_ID[d.customer].name}, ${d.happiness}% happy`),
      d => {
        const c = CUSTOMERS_BY_ID[d.customer];
        const best = game.breeds.find(b => b.id === d.roles.best);
        return `<b>${c.name}</b> took home ${d.catName} the ${d.breedName}.<br>${d.happiness}% happy · ${starText(d.stars)}` +
          (d.role === 'best' ? '<br>That was the best cat on the counter!' : `<br>The best match was the ${best ? best.name : 'another cat'}.`);
      });

    table(el.body, `Day ${day} visits`, ['Visitor', 'Cat', 'Happiness', 'Stars', 'Pick'],
      visits.map(d => [CUSTOMERS_BY_ID[d.customer].name, `${d.catName} the ${d.breedName}`, d.happiness + '%', d.stars, d.role]));

    return open('Close the café ▸');
  }

  return { showVisit, showDay };
})();

window.Scorecard = Scorecard;