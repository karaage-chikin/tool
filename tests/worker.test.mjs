import test from "node:test";
import assert from "node:assert/strict";
import { validPng, corsHeaders } from "../worker.js";

function crc32(bytes) {
  let crc=0xffffffff;
  for(const value of bytes){crc^=value;for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
  return (crc^0xffffffff)>>>0;
}
function chunk(type,data) {
  const name=new TextEncoder().encode(type),out=new Uint8Array(12+data.length),view=new DataView(out.buffer);
  view.setUint32(0,data.length,false);out.set(name,4);out.set(data,8);
  view.setUint32(8+data.length,crc32(out.subarray(4,8+data.length)),false);return out;
}
function pngHeader(width=128,height=128) {
  const ihdr=new Uint8Array(13),v=new DataView(ihdr.buffer);
  v.setUint32(0,width,false);v.setUint32(4,height,false);ihdr[8]=8;ihdr[9]=6;
  const parts=[new Uint8Array([137,80,78,71,13,10,26,10]),chunk("IHDR",ihdr),chunk("IDAT",new Uint8Array([0])),chunk("IEND",new Uint8Array())];
  const bytes=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.length;}return bytes;
}

test("accepts a complete bounded RGBA PNG",()=>{assert.equal(validPng(pngHeader()),true);});
test("rejects a wrong PNG signature",()=>{const bytes=pngHeader();bytes[0]=0;assert.equal(validPng(bytes),false);});
test("rejects invalid and excessive dimensions",()=>{assert.equal(validPng(pngHeader(0,128)),false);assert.equal(validPng(pngHeader(8193,1)),false);assert.equal(validPng(pngHeader(8192,8192)),false);});
test("rejects non-RGBA and undersized data",()=>{const bytes=pngHeader();bytes[29]=2;const ihdrCrcOffset=8+8+13;new DataView(bytes.buffer).setUint32(ihdrCrcOffset,crc32(bytes.subarray(12,ihdrCrcOffset)),false);assert.equal(validPng(bytes),false);assert.equal(validPng(new Uint8Array(8)),false);});
test("rejects corrupted chunk CRC and missing IEND",()=>{const corrupt=pngHeader();corrupt[30]^=1;assert.equal(validPng(corrupt),false);assert.equal(validPng(pngHeader().slice(0,-12)),false);});
test("CORS only advertises the GitHub Pages origin",()=>{const headers=corsHeaders("https://karaage-chikin.github.io");assert.equal(headers["Access-Control-Allow-Origin"],"https://karaage-chikin.github.io");assert.equal(headers["X-Content-Type-Options"],"nosniff");});
