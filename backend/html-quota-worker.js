import {parentPort,workerData} from 'node:worker_threads';
import {load} from 'cheerio';
try{
  const {html,selector,attribute}=workerData;
  const $=load(html),nodes=$(selector);
  if(nodes.length!==1)throw Error('Selector harus cocok dengan tepat satu elemen');
  const raw=(attribute?nodes.attr(attribute):nodes.text())?.trim();
  if(!/^\d+$/.test(raw||'')||!Number.isSafeInteger(Number(raw)))throw Error('Elemen kuota harus berisi angka bulat');
  parentPort.postMessage({quota:Number(raw)});
}catch{parentPort.postMessage({error:'Mapping HTML tidak valid'})}
