const STORAGE_KEY = 'family-weight-records-v2';

const csvInput = document.getElementById('csvInput');
const memberSelect = document.getElementById('memberSelect');
const recordsBody = document.getElementById('recordsBody');
const memberStats = document.getElementById('memberStats');
const overallStats = document.getElementById('overallStats');
const loadDemoBtn = document.getElementById('loadDemoBtn');
const clearBtn = document.getElementById('clearBtn');
const importSummary = document.getElementById('importSummary');

let memberChart;
let overallChart;
let memberCompareChart;
let records = loadRecords();

init();

function init() {
  bindEvents();
  renderAll();
}

function bindEvents() {
  csvInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        const imported = sanitizeRecords(results.data);
        const before = records.length;
        records = mergeRecords(records, imported.validRows);
        const inserted = Math.max(records.length - before, 0);
        saveRecords(records);
        renderAll();

        const msg = [
          `✅ 导入完成：有效 ${imported.validRows.length} 条`,
          `⚠️ 无效 ${imported.invalidRows} 条`,
          `🔁 新增 ${inserted} 条（重复项自动覆盖）`
        ].join(' / ');
        importSummary.textContent = msg;
      },
      error: () => {
        importSummary.textContent = '❌ CSV 解析失败，请检查文件格式。';
      }
    });
  });

  memberSelect.addEventListener('change', renderMemberSection);

  loadDemoBtn.addEventListener('click', async () => {
    const res = await fetch('sample-data.csv');
    const csvText = await res.text();
    const parsed = Papa.parse(csvText, { header: true, skipEmptyLines: true });
    const imported = sanitizeRecords(parsed.data);
    records = mergeRecords(records, imported.validRows);
    saveRecords(records);
    renderAll();
    importSummary.textContent = `✅ 示例数据加载完成：${imported.validRows.length} 条`;
  });

  clearBtn.addEventListener('click', () => {
    if (!confirm('确认清空本地所有体重记录吗？')) return;
    records = [];
    saveRecords(records);
    renderAll();
    importSummary.textContent = '🧹 数据已清空。';
  });
}

function sanitizeRecords(rows) {
  let invalidRows = 0;

  const validRows = rows
    .map((row) => {
      const date = normalizeDate(String(row.date || '').trim());
      const name = String(row.name || '').trim();
      const weight = Number(row.weight);

      const ok = date && name && Number.isFinite(weight) && weight > 0;
      if (!ok) {
        invalidRows += 1;
        return null;
      }
      return { date, name, weight };
    })
    .filter(Boolean)
    .sort(compareRecord);

  return { validRows, invalidRows };
}

function normalizeDate(input) {
  const normalized = input.replace(/\//g, '-');
  const dateObj = new Date(normalized);
  if (Number.isNaN(dateObj.getTime())) return '';

  const y = dateObj.getUTCFullYear();
  const m = String(dateObj.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function compareRecord(a, b) {
  if (a.date === b.date) return a.name.localeCompare(b.name, 'zh-Hans-CN');
  return a.date.localeCompare(b.date);
}

function mergeRecords(current, imported) {
  const map = new Map();
  [...current, ...imported].forEach((r) => {
    map.set(`${r.date}__${r.name}`, r);
  });

  return Array.from(map.values()).sort(compareRecord);
}

function saveRecords(list) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
}

function loadRecords() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return [];

  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((r) => ({ date: normalizeDate(String(r.date || '')), name: String(r.name || ''), weight: Number(r.weight) }))
      .filter((r) => r.date && r.name && Number.isFinite(r.weight) && r.weight > 0)
      .sort(compareRecord);
  } catch {
    return [];
  }
}

function renderAll() {
  renderMemberOptions();
  renderMemberSection();
  renderOverallSection();
  renderCompareSection();
  renderTable();
}

function renderMemberOptions() {
  const members = [...new Set(records.map((r) => r.name))];
  const previous = memberSelect.value;
  memberSelect.innerHTML = '';

  if (!members.length) {
    const option = document.createElement('option');
    option.value = '';
    option.textContent = '暂无成员';
    memberSelect.append(option);
    return;
  }

  members.forEach((name) => {
    const option = document.createElement('option');
    option.value = name;
    option.textContent = name;
    memberSelect.append(option);
  });

  if (members.includes(previous)) {
    memberSelect.value = previous;
  }
}

function renderMemberSection() {
  const selected = memberSelect.value;
  const memberRecords = records.filter((r) => r.name === selected);

  if (memberChart) memberChart.destroy();
  memberChart = new Chart(document.getElementById('memberChart'), {
    type: 'line',
    data: {
      labels: memberRecords.map((r) => r.date),
      datasets: [
        {
          label: `${selected || '成员'}体重趋势 (kg)`,
          data: memberRecords.map((r) => r.weight),
          borderColor: '#0ea5e9',
          backgroundColor: 'rgba(14,165,233,0.15)',
          tension: 0.25,
          fill: true
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false
    }
  });

  memberStats.innerHTML = '';
  if (!memberRecords.length) {
    memberStats.append(statCard('状态', '暂无数据'));
    return;
  }

  const first = memberRecords[0].weight;
  const last = memberRecords[memberRecords.length - 1].weight;
  const min = Math.min(...memberRecords.map((r) => r.weight));
  const max = Math.max(...memberRecords.map((r) => r.weight));
  const trend = last - first;

  memberStats.append(
    statCard('记录条数', String(memberRecords.length)),
    statCard('最近体重', `${last.toFixed(1)} kg`),
    statCard('阶段变化', `${trend > 0 ? '+' : ''}${trend.toFixed(1)} kg`),
    statCard('最低 / 最高', `${min.toFixed(1)} / ${max.toFixed(1)} kg`)
  );
}

function renderOverallSection() {
  const byDate = new Map();
  for (const r of records) {
    if (!byDate.has(r.date)) byDate.set(r.date, []);
    byDate.get(r.date).push(r.weight);
  }

  const labels = Array.from(byDate.keys()).sort();
  const avgSeries = labels.map((d) => average(byDate.get(d)));
  const totalSeries = labels.map((d) => sum(byDate.get(d)));

  if (overallChart) overallChart.destroy();
  overallChart = new Chart(document.getElementById('overallChart'), {
    data: {
      labels,
      datasets: [
        {
          type: 'bar',
          label: '家庭总重量 (kg)',
          data: totalSeries,
          backgroundColor: 'rgba(37, 99, 235, 0.25)',
          yAxisID: 'y'
        },
        {
          type: 'line',
          label: '家庭平均体重 (kg)',
          data: avgSeries,
          borderColor: '#2563eb',
          backgroundColor: '#2563eb',
          tension: 0.25,
          yAxisID: 'y1'
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        y: { position: 'left', title: { display: true, text: '总重量(kg)' } },
        y1: { position: 'right', grid: { drawOnChartArea: false }, title: { display: true, text: '平均体重(kg)' } }
      }
    }
  });

  overallStats.innerHTML = '';
  if (!records.length) {
    overallStats.append(statCard('状态', '暂无数据'));
    return;
  }

  const members = [...new Set(records.map((r) => r.name))];
  const latestDate = labels[labels.length - 1];
  const latestAvg = avgSeries[avgSeries.length - 1];
  const latestTotal = totalSeries[totalSeries.length - 1];

  overallStats.append(
    statCard('成员人数', String(members.length)),
    statCard('总记录数', String(records.length)),
    statCard('最新日期', latestDate),
    statCard('最新平均 / 总量', `${latestAvg.toFixed(1)}kg / ${latestTotal.toFixed(1)}kg`)
  );
}

function renderCompareSection() {
  const memberLatest = latestByMember(records);
  const labels = Array.from(memberLatest.keys());
  const values = labels.map((name) => memberLatest.get(name).weight);

  if (memberCompareChart) memberCompareChart.destroy();
  memberCompareChart = new Chart(document.getElementById('memberCompareChart'), {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        label: '成员最近体重 (kg)',
        data: values,
        backgroundColor: ['#38bdf8', '#34d399', '#fbbf24', '#f87171', '#a78bfa']
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false
    }
  });
}

function latestByMember(list) {
  const map = new Map();
  list.forEach((r) => {
    const old = map.get(r.name);
    if (!old || old.date <= r.date) map.set(r.name, r);
  });
  return map;
}

function renderTable() {
  recordsBody.innerHTML = '';

  [...records].reverse().forEach((r) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${r.date}</td><td>${r.name}</td><td>${r.weight.toFixed(1)}</td>`;
    recordsBody.append(tr);
  });
}

function average(list) {
  return sum(list) / (list.length || 1);
}

function sum(list) {
  return list.reduce((acc, n) => acc + n, 0);
}

function statCard(label, value) {
  const div = document.createElement('div');
  div.className = 'stat-item';
  div.innerHTML = `<div class="label">${label}</div><div class="value">${value}</div>`;
  return div;
}
