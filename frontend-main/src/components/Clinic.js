import React from 'react';

// Layered vector landscape shared by the login page and reception banner.
export default function Clinic() {
  const trees = [[35,332,1],[95,330,.75],[152,330,1.25],[215,332,.63],[503,328,.85],[565,337,1.45],[622,335,1]];
  return <svg className="clinic" viewBox="0 0 660 400" aria-hidden="true">
    <defs>
      <pattern id="glass" width="34" height="32" patternUnits="userSpaceOnUse">
        <path fill="#509f9c" d="M0 0h29v22H0z"/>
        <path fill="#83bfb5" d="M0 0h21L0 20z"/>
        <path stroke="#c8e3d8" strokeWidth="2" d="M14 0v22"/>
      </pattern>
      <g id="tree">
        <ellipse fill="#418d78" cy="-52" rx="22" ry="47"/>
        <path fill="#69ad89" d="M0-99C-29-95-31-8 0-5Z"/>
        <path d="M0 0v-74m0 41-13-17M0-50l11-15" stroke="#225d54" strokeWidth="3" fill="none"/>
      </g>
    </defs>
    <circle cx="474" cy="123" r="87" fill="#ffda95"/>
    <g fill="#fffef3" opacity=".9">
      <path d="M87 130q4-15 27-15 23-47 61-9 27-9 39 13 24-1 32 11Z"/>
      <path d="M479 125q8-15 25-14 15-31 48-13 16-3 25 12 19-1 27 15Z"/>
    </g>
    <path d="M0 210Q79 149 160 195T338 210Q412 157 466 181T660 142V400H0Z" fill="#a5d6c2"/>
    <path d="M0 242Q72 190 202 236T444 234Q561 173 660 207V400H0Z" fill="#76b6a3"/>
    <path d="M0 285Q130 232 282 272T660 245V400H0Z" fill="#478f80"/>
    <g fill="none" stroke="#28665e" strokeWidth="3" strokeLinecap="round">
      <path d="M227 78q10-2 16 7 3-11 14-13M279 48q7 0 11 6 3-8 10-9M165 62q7 0 12 6 3-8 11-8"/>
    </g>
    <path fill="#e2eadb" d="M120 195h420v138H120z"/>
    <path fill="url(#glass)" d="M137 219h389v84H137z"/>
    <path fill="#276e69" d="M108 188h444v12H108z"/>
    <path fill="#a6cfc1" d="M261 117h203v211H261z"/>
    <path fill="#fff9e8" d="M239 117h183v212H239z"/>
    <path fill="#225d59" d="M229 109h244v12H229z"/>
    <path fill="#008579" d="M322 136h17v15h15v17h-15v15h-17v-15h-15v-17h15z"/>
    <path fill="url(#glass)" d="M257 192h149v55H257z"/>
    <path fill="#245d58" d="M277 274h108v55H277z"/>
    <path fill="#7dbbae" d="M294 282h35v47h-35zm39 0h35v47h-35z"/>
    <path fill="#1b726a" d="M243 266h177v11H243z"/>
    <path fill="#f1b977" d="M243 266l19-13h141l17 13z"/>
    <path fill="#c1dcb0" d="M0 326h660v74H0z"/>
    <path fill="#fff1d6" d="M287 326h90l109 74H156z"/>
    {trees.map(([x,y,s]) => <use key={x} href="#tree" transform={`translate(${x} ${y}) scale(${s})`}/>)}
    <path fill="#236f60" d="M0 324q49-54 101-9 33-22 62 8 85-19 121 22L0 390Zm660-14q-84-33-136 8-31-18-61 9-56-4-85 19l282 52Z"/>
    <path fill="#124f49" d="M0 351q141-23 259 49H0zm660-12q-134-29-238 61h238z"/>
  </svg>;
}
