// Executado no <head> antes da primeira pintura: aplica tema, contraste, fonte e
// demais preferências salvas, evitando que a página "pisque" no tema errado.
export const PREFS_KEY='chama-accessibility';
// Tamanho base do texto do site, em % do padrão do navegador (deve bater com html{font-size} no CSS).
export const BASE_FONT=106.25;
export const prefsScript=`(function(){try{var h=document.documentElement,p={};try{p=JSON.parse(localStorage.getItem('${PREFS_KEY}')||'{}')||{}}catch(e){}
var dark=p.theme?p.theme==='dark':matchMedia('(prefers-color-scheme: dark)').matches;
h.dataset.theme=dark?'dark':'light';h.dataset.contrast=String(p.contrast===true);
h.dataset.motion=(p.reduce===true||matchMedia('(prefers-reduced-motion: reduce)').matches)?'reduced':'full';
['spacing','links','readable','cursor'].forEach(function(k){h.dataset[k]=String(p[k]===true)});
var f=typeof p.font==='number'?Math.max(100,Math.min(150,p.font)):100;if(f!==100)h.style.fontSize=(f*${BASE_FONT}/100)+'%';
h.classList.add('js-reveal');setTimeout(function(){if(!window.__chamaReady)h.classList.remove('js-reveal')},4000);
}catch(e){}})();`;
