// 一次性脚本：把 metisziwei 的 cities.ts 转成 cities.json（P0 城市经纬度表）
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(
  path.resolve(__dirname, '../../_extracted/ziwei-doushu-main (1)/ziwei-doushu-main/lib/ziwei/cities.ts'),
  'utf8'
);
const start = src.indexOf('=', src.indexOf('PROVINCES')) + 1;
const end = src.indexOf('];', start);
const body = src
  .slice(start, end + 1)
  .replace(/\/\/[^\n]*/g, '')        // 去行注释
  .replace(/'/g, '"')                 // 单引号 → 双引号
  .replace(/([{,]\s*)(\w+)\s*:/g, '$1"$2":') // 裸键名加引号
  .replace(/,(\s*[}\]])/g, '$1');             // 去尾逗号

const data = JSON.parse(body);
fs.writeFileSync(path.join(__dirname, 'cities.json'), JSON.stringify(data), 'utf8');
console.log('provinces:', data.length, 'cities:', data.reduce((n, p) => n + p.cities.length, 0));
