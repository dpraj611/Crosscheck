import { $, esc, icon, box, modes, request, showDialog, notice, fmt, pct, download } from './ui.js'

export function guide() {
  showDialog('Quick guide',`<div class="guide">
    ${box('play')}<div><h3>Replay a conversation</h3><p>Choose Examples or start with the help desk call. Replay reveals one text turn every 2.2 seconds. The strip represents word lengths, with no audio or voice analysis.</p></div>
    ${box('scan-line')}<div><h3>Inspect the decision</h3><p>Click a highlight to see the matching rule. Step back one turn to see what changed. Edit the text with the pencil button, or choose New analysis to try your own input.</p></div>
    ${box('flask-conical')}<div><h3>Test the detector</h3><p>In the red team lab, compare the URL model to the combined system on fictional cases. Change the threshold and inspect missed cases and false alarms.</p></div>
    ${box('cpu')}<div><h3>Understand the limits</h3><p>The model card shows measured performance for hostnames only. The English rules can miss indirect requests and misread quotations. A low score never confirms safety.</p></div>
    </div><button id="how" class="primary">How scoring works ${icon('arrow-right',16)}</button>`)
  $('how').onclick = scoring
}

export function scoring() {
  showDialog('How scoring works',`<div class="formula">Risk = highest URL score + rule points</div>
    <div class="prose"><p>Logistic regression scores hostname structure from 0 to 99. A missing URL contributes zero points. Only the highest score counts, even if the link appears repeatedly.</p>
    <p>Each English text rule contributes once per case, across all speakers. Authority adds 5 points, urgency 10, bypass or secrecy 15 each, payment 40, remote access 50, and a credential request 60.</p>
    <p>The sum is capped at 100. This is a policy score, not a probability. The lab lets you experiment with the alert threshold separately.</p></div>
    <div class="bands"><span class="badge teal">Low · 0–29</span><span class="badge amber">Medium · 30–59</span><span class="badge red">High · 60–100</span></div>`)
}

const outcome = (r,threshold) => r.score >= threshold ?
  (r.expected?'Detected':'False alarm') : (r.expected?'Missed':'Clear')

function comparison(label, counts, color) {
  const {tp,fp,fn,tn} = counts
  return `<div class="compare-row"><div><strong>${label}</strong><span>${tp} of ${tp+fn} caught</span></div>
    <progress class="${color}" max="${tp+fn}" value="${tp}"></progress>
    <small>${fn} missed &nbsp; · &nbsp; ${fp} false alarm${fp===1?'':'s'} across ${fp+tn} benign cases</small></div>`
}

export async function setupLab(cases, loadCase) {
  let result, filter='All', hostTest=false
  const find = id => cases.find(c=>c.id===id)
  $('lab').innerHTML = `<div class="page-heading"><div><h1>Red team lab</h1>
    <p>Compare the combined detector with the URL model and inspect their mistakes.</p></div>
    <div class="actions"><button id="save-lab">${icon('download')}Export results</button>
    <button id="run" class="primary">${icon('play',16)}Run suite</button></div></div>
    <div id="lab-tabs" class="filters">
      <button id="cases-tab" aria-pressed="true">${icon('messages-square',16)}Case suite</button>
      <button id="hosts-tab" aria-pressed="false">${icon('cpu',16)}Hostname stress test</button>
    </div>
    <div class="lab-grid">
      <article class="card padded"><h2>${icon('sliders-horizontal')}Alert threshold</h2>
        <div class="threshold"><output id="value" for="cutoff">60</output><span>/ 100</span></div>
        <input type="range" id="cutoff" aria-label="Lab alert threshold" min="30" max="90" step="5" value="60">
        <div class="range"><span>30 · More alerts</span><button class="plain" id="reset">Reset to 60</button><span>90 · Fewer alerts</span></div>
        <p class="muted" id="lab-note" role="status"></p>
      </article>
      <article class="card padded"><h2>${icon('chart-no-axes-column')}<span id="compare-title"></span></h2><div id="comparison"></div></article>
    </div>
    <article class="card results" id="host-results" hidden></article>
    <article class="card results" id="case-results">
      <div class="panel-heading"><h2>Case results <span class="count" id="total"></span></h2>
        <div class="filters" id="filters">${['All','Missed','False alarm'].map(f=>`<button class="plain" data-filter="${f}">${f==='False alarm'?'False alarms':f}</button>`).join('')}</div>
      </div>
      <p class="muted">These hand-labelled examples test specific behaviors. They cannot estimate real-world accuracy. Select a case to inspect it.</p>
      <div class="table-wrap"><table><thead><tr><th>Scenario</th><th>Expected</th><th>URL only</th><th>Combined</th><th>First alert</th><th>Result</th><th></th></tr></thead><tbody id="rows"></tbody></table></div>
    </article>`

  function renderComparison() {
    $('case-results').hidden = hostTest
    $('host-results').hidden = !hostTest
    $('cases-tab').setAttribute('aria-pressed',!hostTest)
    $('hosts-tab').setAttribute('aria-pressed',hostTest)
    $('compare-title').textContent = hostTest ? 'Phishing recall by hostname' : 'Detection comparison'
    if (!hostTest) {
      $('comparison').innerHTML = comparison('URL only',result.baseline,'slate')+comparison('Combined',result.combined,'teal')
      return
    }
    const groups = Object.entries(result.host_subsets)
    const total = groups.reduce((sum,[,counts])=>sum+Object.values(counts).reduce((a,b)=>a+b),0)
    $('comparison').innerHTML = groups.map(([label,{tp,fn,fp,tn}])=>
      `<div class="compare-row"><div><strong>${label}</strong><span>${pct(tp/(tp+fn))} recall</span></div>
        <progress class="teal" max="${tp+fn}" value="${tp}"></progress>
        <small>${fmt(tp)} detected out of ${fmt(tp+fn)} phishing hosts</small></div>`).join('')
    $('host-results').innerHTML = `<div class="panel-heading"><h2>Held-out hosts <span class="count">${fmt(total)}</span></h2>
      <a href="#model">Model card ${icon('arrow-right',16)}</a></div>
      <p class="muted">Same URL model and cutoff for both groups. Compare the share of legitimate hosts flagged in each group.</p>
      <div class="table-wrap"><table><thead><tr><th>Hostname</th><th>Phishing</th><th>Missed</th><th>Legitimate</th><th>False alerts</th><th>False positive rate</th></tr></thead>
      <tbody>${groups.map(([label,{tp,fn,fp,tn}])=>
        `<tr><td><strong>${label}</strong></td><td>${fmt(tp+fn)}</td><td>${fmt(fn)}</td><td>${fmt(tn+fp)}</td><td>${fmt(fp)}</td><td><strong>${pct(fp/(fp+tn))}</strong></td></tr>`).join('')}
      </tbody></table></div><p class="muted">These are aggregate scores from the UCI test split. Groups use the digit count feature after host normalization. They differ in other ways too, so the comparison cannot establish causation.</p>`
  }
  $('cases-tab').onclick = () => { hostTest=false; renderComparison() }
  $('hosts-tab').onclick = () => { hostTest=true; renderComparison() }
  function renderRows() {
    const rows = result.rows.filter(r=>filter==='All'||outcome(r,result.threshold)===filter)
    document.querySelectorAll('[data-filter]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.filter===filter))
    $('total').textContent = rows.length
    $('rows').innerHTML = rows.map(r=>{
      const c = find(r.id)
      const name = outcome(r,result.threshold)
      return `<tr data-id="${r.id}"><td><button class="plain case-row">${icon(modes[c.mode][0],17)}${esc(c.title)}</button></td>
        <td>${r.expected?'Alert':'No alert'}</td><td>${r.has_url?r.baseline:'No URL'}</td>
        <td><strong>${r.score}</strong></td><td>${r.first_alert?'Turn '+r.first_alert:'—'}</td>
        <td><span class="badge ${({Detected:'teal',Clear:'slate',Missed:'red','False alarm':'amber'})[name]}">${name}</span></td>
        <td>${icon('chevron-right',15)}</td></tr>`
    }).join('') || '<tr><td colspan="7">No cases match this filter at the current threshold.</td></tr>'
    document.querySelectorAll('#rows tr[data-id]').forEach(tr=>tr.onclick=()=>{
      const row = rows.find(r=>r.id===tr.dataset.id)
      loadCase(find(row.id),{...row,threshold:result.threshold}).catch(e=>notice(e.message))
    })
  }
  async function run(announce=false) {
    const cutoff = +$('cutoff').value
    $('run').disabled = true
    try {
      result = await request('lab',{threshold:cutoff})
      renderComparison()
      renderRows()
      if (announce) notice(`Both tests updated at threshold ${cutoff}.`)
    } finally {
      $('run').disabled = false
      updateNote()
    }
  }
  function updateNote() {
    const changed = Number($('cutoff').value) !== result?.threshold
    $('value').textContent = $('cutoff').value
    $('lab-note').textContent = changed ? `Results still use ${result?.threshold ?? 60}. Run the suite to apply the change.` :
      `Results shown at ${result.threshold}. The analyzer stays at 60.`
    $('save-lab').disabled = changed
  }
  $('cutoff').oninput = updateNote
  $('run').onclick = () => run(true).catch(e=>notice(e.message))
  $('reset').onclick = () => { $('cutoff').value = 60; $('run').click() }
  $('save-lab').onclick = () => download('crosscheck-lab.json',JSON.stringify({
    description:'Rows are fictional regression cases. No URL means no baseline alert. Host subsets use UCI held-out data.',
    ...result, rows:result.rows.map(r=>({...r,title:find(r.id).title,result:outcome(r,result.threshold)}))
  },null,2),'application/json')
  document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{ filter=b.dataset.filter; renderRows() })
  await run()
}

export function renderModel(model) {
  const m = model.metrics, [[tn,fp],[fn,tp]] = m.confusion
  const cards = [['Precision',pct(m.precision),'Of flagged hosts, how many were phishing?'],
    ['Recall',pct(m.recall),'How many phishing hosts were flagged?'],
    ['F1 score',m.f1.toFixed(3),'Harmonic mean of precision and recall.'],
    ['ROC AUC',m.roc_auc.toFixed(3),'Ranking quality across thresholds.']]
  $('model').innerHTML = `<div class="page-heading"><div><h1>Model card</h1>
    <p>Logistic regression on hostname structure · Phishing is the positive class.</p></div>
    <a class="button" href="#lab">${icon('flask-conical')}Open red team lab</a></div>
    <div class="model-stats">${cards.map(([label,value,note])=>`<article class="card padded">
      <h3>${label}</h3><strong>${value}</strong><small>${note}</small></article>`).join('')}</div>
    <div class="columns">
    <article class="card padded prose"><h2>${icon('database')}Data and validation</h2>
      <p>The <a href="https://archive.ics.uci.edu/dataset/967/phiusiil%2Bphishing%2Burl%2Bdataset" target="_blank" rel="noreferrer">PhiUSIIL dataset ${icon('external-link',13)}</a> by Prasad and Chandra contains ${fmt(m.source_rows)} labelled URLs. Duplicate hosts were collapsed and ${m.ambiguous_hosts} conflicting hosts removed.</p>
      <p>Related hosts were grouped by registered domain before the split. The scaler was fitted only on training data.</p>
      <div class="split"><div>${fmt(m.train)}<small>Training hosts</small></div><div>${fmt(m.test)}<small>Test hosts</small></div></div>
    </article>
    <article class="card padded"><h2>${icon('layout-grid')}Confusion matrix</h2>
      <table class="matrix"><thead><tr><th>Actual class</th><th>No alert</th><th>Alert</th></tr></thead>
      <tbody><tr><td>Legitimate</td><td class="teal">${fmt(tn)}</td><td class="red">${fmt(fp)}</td></tr>
      <tr><td>Phishing</td><td class="red">${fmt(fn)}</td><td class="teal">${fmt(tp)}</td></tr></tbody></table>
      <p class="muted">Held-out hostnames at the 60-point cutoff. These numbers exclude conversation rules and lab cases.</p>
    </article>
    <article class="card padded prose"><h2>${icon('cpu')}From features to score</h2>
      <p>Each feature is centered and divided by its training standard deviation. The model sums the weighted features, adds an intercept and applies the sigmoid function.</p>
      <div class="tags">${model.names.map(s=>`<span>${s}</span>`).join('')}</div>
      <p>Open a URL example in the analyzer to inspect each contribution. Only the highest hostname score adds to the conversation score.</p>
    </article>
    <article class="card padded prose"><h2>${icon('triangle-alert')}Where it fails</h2>
      <p>In this dataset, ${pct(m.path_rate_by_class[1])} of phishing URLs and ${pct(m.path_rate_by_class[0])} of legitimate ones have a non-root path. Excluding paths avoids learning that ordinary article links imply phishing.</p>
      <p>Numbered domains can trigger false alarms. Compromised pages on familiar hosts may look ordinary. The model does not fetch pages, check reputation, verify identity, or detect deepfakes.</p>
      <p>English text cues use hand-written rules. Quoted examples, indirect language and unfamiliar wording can change the outcome.</p>
    </article></div>`
}
