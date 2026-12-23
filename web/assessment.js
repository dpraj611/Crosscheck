import { $, esc, icon, box, signals } from './ui.js'

export function snapshot(turns) {
  const now = turns.at(-1)
  const links = turns.flatMap(t => t.links)
  const best = links.filter(l => l.host).sort((a,b) => b.points - a.points)[0]
  const findings = turns.flatMap(t => t.findings)
  if (best) findings.push({
    key:'url', label:'URL model', points:best.points, quote:best.host, turn:best.turn,
    why:'Only the highest-scoring hostname contributes. The feature table below shows how it was scored.'
  })
  const has = key => findings.some(f => f.key === key)
  const level = now.score >= 60 ? 'High' : now.score >= 30 ? 'Medium' : 'Low'
  let advice = 'Few warning signs found. Verify unfamiliar requests independently.'
  if (best && best.points >= 30) advice = 'Check the address independently before opening the link.'
  if (has('authority') || has('urgency')) advice = 'Verify the sender through a known channel before acting.'
  if (has('secrecy') || has('bypass')) advice = 'Pause and follow the usual verification process.'
  if (has('remote')) advice = 'Decline remote access. Contact support through a trusted channel.'
  if (has('payment')) advice = 'Hold the payment and confirm the details with a known contact.'
  if (has('secret')) advice = 'Don’t share the code or password. Verify the request through a trusted channel.'
  if (!best && links.length && !now.score) advice = 'A link could not be checked. Verify its address independently.'
  return {now, links, best, findings, level, advice}
}

// A 50-tick dial. Gray ticks are the remaining distance to 100.
function gauge(score) {
  const ticks = []
  for (let i=0; i<50; i++) {
    const color = i >= Math.round(score/2) ? '#e6ebf0' :
      i < 15 ? '#0eac8a' : i < 30 ? '#f3b438' : i < 38 ? '#fa8547' : '#ef5352'
    ticks.push(`<path d="M10 88H24" stroke="${color}" stroke-width="3.35" stroke-linecap="round"
      transform="rotate(${180*i/49} 90 88)"/>`)
  }
  return `<svg class="gauge" viewBox="0 0 180 102" role="img" aria-label="Risk score ${score} out of 100">
    ${ticks.join('')}<text x="90" y="72" text-anchor="middle" class="digits">${score}</text>
    <text x="90" y="94" text-anchor="middle" class="denom">/ 100</text></svg>`
}

export function renderRisk(turns) {
  const {now, links, best, findings, level, advice} = snapshot(turns)
  const theme = {High:'red', Medium:'amber', Low:'teal'}[level]
  $('verdict').innerHTML = `${gauge(now.score)}<div>
    <span class="badge ${theme}">${icon(level === 'High' ? 'triangle-alert' : level === 'Medium' ? 'circle-alert' : 'shield-check',16)}${level} risk</span>
    <p>${advice}</p></div>`
  $('signals').innerHTML = `<div class="signal-title"><h3>Detected signals</h3><span class="count">${findings.length}</span></div>
    ${findings.map(f => `<details id="finding-${f.key}" class="finding">
      <summary>${box(...signals[f.key])}
        <span class="finding-text"><strong>${f.label}</strong><small>“${esc(f.quote)}”</small></span>
        <span class="points ${signals[f.key][1]}">+${f.points}</span>${icon('chevron-down',16)}
      </summary><div class="why">${f.why} <strong>Turn ${f.turn}</strong></div>
    </details>`).join('') || `<div class="empty">${icon('scan-search',28)}
        <strong>No signals detected yet</strong><span>A low score doesn’t guarantee safety.</span></div>`}
    ${links.some(l => l.error) ? '<p class="warning">At least one link could not be parsed and was excluded.</p>' : ''}
    <div class="baseline">${icon('link-2',17)} URL-only score
      <strong>${best ? now.baseline + ' / 100' : links.length ? 'Unavailable' : 'No URL found'}</strong>
    </div>`
}

export function renderHosts(turns) {
  const {links, best} = snapshot(turns)
  const panel = $('url-report')
  panel.hidden = !best
  if (!best) return
  panel.innerHTML = `<div class="panel-heading"><h2>${icon('globe')}URL evidence</h2>
    <a href="#model">Model card ${icon('arrow-right',15)}</a></div>
    <p class="muted">Only the highest-scoring host adds points. Contributions below are in log-odds. Positive values raise the model score.</p>
    ${links.filter(l => l.host).map(link => `<details class="host" ${link===best?'open':''}>
      <summary>${icon('link-2')}<strong>${esc(link.host)}</strong><span>${link.points} / 100</span>${icon('chevron-down')}</summary>
      <table><thead><tr><th>Feature</th><th>Value</th><th>Contribution</th></tr></thead>
      <tbody>${link.terms.map(t=>`<tr><td>${t.name}</td><td>${t.value}</td>
        <td>${t.effect > 0?'+':''}${t.effect.toFixed(3)}</td></tr>`).join('')}
        <tr><td>Intercept</td><td>—</td><td>${link.bias.toFixed(3)}</td></tr></tbody></table></details>`).join('')}`
}

// Plot measured values at each turn. The curve is purely a visual interpolation.
export function timeline(turns, index, seek) {
  const panel = $('timeline')
  panel.hidden = turns.length < 2
  if (panel.hidden) return
  const width = Math.max(270, panel.clientWidth - 56)
  const x = i => 38 + (width - 68) * i / (turns.length - 1)
  const y = score => 18 + (100 - score) * 1.22
  const shown = turns.slice(0,index+1)
  const step = Math.ceil(turns.length / Math.max(2,Math.floor(width / 87)))
  const path = field => shown.map((t,i) => {
    if (!i) return `M${x(i)} ${y(t[field])}`
    const mid = (x(i)+x(i-1))/2
    return `C${mid} ${y(turns[i-1][field])} ${mid} ${y(t[field])} ${x(i)} ${y(t[field])}`
  }).join(' ')
  const first = shown.findIndex(t => t.score >= 60)
  const dots = shown.map((t,i) =>
    `<circle cx="${x(i)}" cy="${y(t.score)}" r="${i === index ? 5 : 4}" fill="${t.score >= 60?'#ec5555':'#008778'}" stroke="white" stroke-width="2"/>`).join('')
  panel.innerHTML = `<div class="panel-heading timeline-head"><h2>${icon('activity',20)}Risk timeline</h2>
      <div class="legend"><span>Combined</span><span>URL only</span><span>Alert threshold</span></div></div>
    <svg class="chart" viewBox="0 0 ${width} 178" role="img" aria-label="Risk by turn: ${shown.map(t=>t.score).join(', ')}">
      <defs><linearGradient id="wash" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#12ac96" stop-opacity=".19"/><stop offset="1" stop-color="#12ac96" stop-opacity=".02"/></linearGradient></defs>
      ${[100,80,60,40,20,0].map(n=>`<text x="25" y="${y(n)+4}" text-anchor="end">${n}</text>
        <path d="M38 ${y(n)} H${x(turns.length-1)}" stroke="${n===60?'#ef9393':'#e6ebf0'}" stroke-dasharray="${n===60?'5 5':'0'}"/>`).join('')}
      <path d="${path('score')} L${x(index)} 140 L38 140Z" fill="url(#wash)"/>
      <path d="${path('score')}" stroke="#008778" fill="none" stroke-width="2.6"/>
      <path d="${path('baseline')}" stroke="#8898ae" fill="none" stroke-width="2" stroke-dasharray="6 5"/>
      ${dots}
      ${turns.map((t,i)=>`<g data-seek="${i}" class="chart-point">
       ${(i%step===0 || i===turns.length-1) && (i===turns.length-1 || turns.length-1-i >= step || i===0) ?
         `<text x="${x(i)}" y="165" text-anchor="middle">${t.time || 'Turn '+(i+1)}</text>`:''}
       <rect x="${x(i)-(x(1)-x(0))/2}" y="0" width="${x(1)-x(0)}" height="178" fill="transparent"><title>Turn ${i+1}${i<=index?' · Combined '+t.score+' · URL only '+t.baseline:''}</title></rect>
       </g>`).join('')}
    </svg>
    <div class="timeline-note">${icon(first<0?'info':'triangle-alert',16)}
    ${first<0?'No alert through turn '+(index+1)+'.':'First alert at turn '+(first+1)+' when the score reached '+turns[first].score+'.'}
    <span>Threshold 60 / 100</span></div>`
  panel.querySelectorAll('[data-seek]').forEach(el => el.onclick = () => seek(+el.dataset.seek))
}
