const tg = window.Telegram?.WebApp;
tg?.ready(); tg?.expand();
const $ = s => document.querySelector(s);
const initData = tg?.initData || "";
const state = { catalog:null, parts:{}, category:"hair_front", color:"#8E79D6", characterId:null, lastRender:null };
const categoryNames = {body:"Тело",hair_back:"Задние волосы",face:"Лицо",eyes:"Глаза",mouth:"Рот и румянец",hair_front:"Передние волосы"};
function toast(message){const el=$("#toast");el.textContent=message;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2400)}
async function api(url, options={}) {
  const response=await fetch(url,{...options,headers:{"Content-Type":"application/json","X-Telegram-Init-Data":initData,...(options.headers||{})}});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||`Ошибка ${response.status}`);
  return data;
}
function chosenId(category){const p=state.parts[category];return typeof p==="string"?p:p?.id}
function setPart(category,id){const old=state.parts[category];state.parts[category]=typeof old==="object"?{...old,id}:{id};renderOptions();renderPreview()}
function setColor(color){state.color=color;const category=state.category;const old=state.parts[category];if(old&&typeof old==="object")state.parts[category]={...old,color};renderColors();renderPreview()}
function renderTabs(){
  $("#categoryTabs").innerHTML=state.catalog.parts.map(p=>`<button data-category="${p.category}" class="${state.category===p.category?"active":""}">${categoryNames[p.category]||p.label}</button>`).join("");
  $("#categoryTabs").querySelectorAll("button").forEach(b=>b.addEventListener("click",()=>{state.category=b.dataset.category;renderTabs();renderOptions();renderColors()}));
}
function renderOptions(){
  const meta=state.catalog.parts.find(p=>p.category===state.category);if(!meta)return;
  $("#categoryTitle").textContent=categoryNames[meta.category]||meta.label;$("#optionCount").textContent=String(meta.options.length).padStart(2,"0");
  $("#options").innerHTML=meta.options.map(o=>`<button class="option ${chosenId(meta.category)===o.id?"selected":""}" data-id="${o.id}">${o.label}</button>`).join("");
  $("#options").querySelectorAll("button").forEach(b=>b.addEventListener("click",()=>setPart(meta.category,b.dataset.id)));
}
function renderColors(){
  const meta=state.catalog.parts.find(p=>p.category===state.category);
  const enabled=meta?.colorable;
  $("#colors").innerHTML=enabled?state.catalog.colors.map(c=>`<button class="color-swatch ${state.color===c?"active":""}" data-color="${c}" style="background:${c}" aria-label="${c}"></button>`).join(""):`<span class="muted">Для этой детали смена цвета не предусмотрена.</span>`;
  $("#colors").querySelectorAll("button").forEach(b=>b.addEventListener("click",()=>setColor(b.dataset.color)));
}
function renderPreview(){
  // Live preview is produced by the same server-side renderer used for export.
  $("#previewFallback").style.display="grid";$("#preview").style.display="none";
  $("#saveState").textContent="Сохрани образ, чтобы обновить предпросмотр";
}
async function refreshPreview(){
  if(!state.characterId)return;
  const r=await api(`/api/studio/characters/${state.characterId}/render`,{method:"POST",body:"{}"});
  const img=$("#preview");img.src=`${r.url}?t=${Date.now()}`;img.style.display="block";$("#previewFallback").style.display="none";state.lastRender=r.url;
}
async function loadCharacters(){
  const data=await api("/api/studio/characters");
  $("#characters").innerHTML=data.characters.length?data.characters.map(c=>`<button class="saved-item" data-id="${c.id}">${escapeHtml(c.name)}</button>`).join(""):`<span class="muted">Пока нет сохранённых персонажей.</span>`;
  $("#characters").querySelectorAll("button").forEach(b=>b.addEventListener("click",()=>openCharacter(b.dataset.id)));
}
function escapeHtml(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
async function openCharacter(id){
  const c=await api(`/api/studio/characters/${id}`);state.characterId=c.id;state.parts=c.parts;$("#characterName").value=c.name;renderTabs();renderOptions();renderColors();await refreshPreview();$("#saveState").textContent="Персонаж загружен";toast("Персонаж открыт");
}
async function saveCharacter(){
  const payload={name:$("#characterName").value,parts:state.parts};
  const c=state.characterId?await api(`/api/studio/characters/${state.characterId}`,{method:"PUT",body:JSON.stringify(payload)}):await api("/api/studio/characters",{method:"POST",body:JSON.stringify(payload)});
  state.characterId=c.id;$("#saveState").textContent="Сохранено";await refreshPreview();await loadCharacters();toast("Персонаж сохранён");
}
async function renderSticker(){
  if(!state.characterId){await saveCharacter();return}
  const r=await api(`/api/studio/characters/${state.characterId}/render`,{method:"POST",body:"{}"});
  state.lastRender=r.url;$("#exportStatus").textContent="WebP готов. Можно опубликовать его в Telegram.";
  $("#telegramStickerLink").classList.remove("disabled");$("#telegramStickerLink").onclick=async e=>{
    e.preventDefault();try{const p=await api(`/api/studio/characters/${state.characterId}/publish`,{method:"POST",body:JSON.stringify({title:$("#characterName").value})});$("#telegramStickerLink").href=p.sticker_url;window.open(p.sticker_url,"_blank");toast("Стикер опубликован")}catch(err){toast(err.message)}
  };
  await refreshPreview();toast("Стикер подготовлен");
}
$("#saveBtn").addEventListener("click",()=>saveCharacter().catch(e=>toast(e.message)));
$("#renderBtn").addEventListener("click",()=>renderSticker().catch(e=>toast(e.message)));
$("#resetBtn").addEventListener("click",()=>{state.parts={...state.catalog.defaults};state.characterId=null;$("#characterName").value="Мой персонаж";renderTabs();renderOptions();renderColors();$("#preview").style.display="none";$("#previewFallback").style.display="grid";$("#saveState").textContent="Новый образ";toast("Создан новый образ")});
$("#myCharactersNav").addEventListener("click",()=>$("#characters").scrollIntoView({behavior:"smooth",block:"center"}));
$("#exportNav").addEventListener("click",()=>$("#exportStatus").scrollIntoView({behavior:"smooth",block:"center"}));
(async()=>{
 try{
  state.catalog=await api("/api/studio/catalog");state.parts={...state.catalog.defaults};
  const me=await api("/api/me");$("#userLabel").textContent=me.firstName?`HI, ${String(me.firstName).toUpperCase()}`:"CREATOR SPACE";
  renderTabs();renderOptions();renderColors();await loadCharacters();
  $("#saveState").textContent="Готов к созданию";
 }catch(e){toast(e.message);$("#saveState").textContent=e.message}
})();
