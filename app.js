"use strict";
/* Anti-clickjacking: GitHub Pages não permite o header frame-ancestors,
   então a página se recusa a aparecer dentro de iframe de outro site. */
if(window.top !== window.self){
  document.documentElement.style.display = 'none';
  try{ window.top.location = window.self.location.href; }catch(e){}
}
/* Declare STORE at the very top to avoid TDZ errors in functions called
   during data-structure initialization (e.g. sellerById). */
let STORE = null;
/* ============================================================
   SUPABASE — client
   ============================================================ */
const SUPABASE_URL = 'https://twgwikobhfzgiavxqxnh.supabase.co';
const SUPABASE_KEY = 'sb_publishable_rY554XHQEHcjsEk-LQRxbw_1KIMcEOo';
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

/* ============================================================
   GIMME GOLF SHOP — data model
   ============================================================ */
const BRANDS = ['TaylorMade','Callaway','Titleist','Ping','Cobra','Mizuno','Srixon','FootJoy','Nike'];
// FootJoy e Nike não fazem tacos hoje; "Outra" abre um campo para a marca.
const TACO_BRANDS = [...BRANDS.filter(b=>b!=='FootJoy' && b!=='Nike'),'PXG','LAB Golf','Scotty Cameron','Cleveland','Wilson','Odyssey','Bettinardi'];
const OTHER_BRAND = 'Outra';
const CONDITION_LEVELS = ['Novo','Excelente','Muito bom','Bom','Usado','Muito usado'];
const BALL_CONDITIONS = ['Novas','Pouco usadas','Usadas','Muito usadas'];
const HANDS = ['Destro','Canhoto'];
const FLEXES = ['Regular','Stiff','X-Stiff','Senior','Ladies'];
const CLUB_TYPES = ['Driver','Madeira','Híbrido','Ferro','Wedge','Putter','Conjunto/Kit'];
const SHAFT_MATERIALS = ['Grafite','Aço'];
/* ---------- fitting online ---------- */
// Ordered from most forgiving/tolerant to least — used both as the taco
// listing's own "categoria de cabeça" field and for the "neighboring
// category" half-score in the nota de aderência calculation (index distance).
const HEAD_CATEGORY = ['Super Game Improvement','Game Improvement','Players Distance','Players','Blade'];
// Ordered by stiffness — used for the flex half-score distance calculation.
const FLEX_ORDER = ['Ladies','Senior','Regular','Stiff','X-Stiff'];
const FITTING_TIPOS = [
  {key:'kit', label:'Kit completo', clubType:'Conjunto/Kit'},
  {key:'ferro', label:'Ferros', clubType:'Ferro'},
  {key:'driver', label:'Driver', clubType:'Driver'},
  {key:'putter', label:'Putter', clubType:'Putter'},
];
const SHOE_SIZES = [38,39,40,41,42,43,44,45];

/* ---------- order / delivery status model ---------- */
// Internal statuses a tracking carrier can report (POC scope: Correios only).
const TRACKING_STATUS = {
  AGUARDANDO_ENVIO: 'AGUARDANDO_ENVIO',
  ENVIADO: 'ENVIADO',
  EM_TRANSITO: 'EM_TRANSITO',
  SAIU_PARA_ENTREGA: 'SAIU_PARA_ENTREGA',
  ENTREGUE: 'ENTREGUE',
  PROBLEMA_NA_ENTREGA: 'PROBLEMA_NA_ENTREGA',
};
const TRACKING_STATUS_LABEL = {
  AGUARDANDO_ENVIO: 'Aguardando envio',
  ENVIADO: 'Objeto postado',
  EM_TRANSITO: 'Em trânsito',
  SAIU_PARA_ENTREGA: 'Saiu para entrega',
  ENTREGUE: 'Entregue',
  PROBLEMA_NA_ENTREGA: 'Problema na entrega',
};
// The marketplace's own pedido (order) lifecycle — distinct from
// TRACKING_STATUS. Correios orders move through it as tracking events come
// in; local/retirada orders skip straight from aguardando_envio to entregue
// once the seller confirms manually.
const ORDER_STATUS_LABEL = {
  aguardando_envio: 'Aguardando envio',
  enviado: 'Enviado',
  em_transito: 'Em trânsito',
  saiu_para_entrega: 'Saiu para entrega',
  problema_entrega: 'Problema na entrega',
  entregue: 'Entregue',
  protecao: 'Período de proteção',
  em_disputa: 'Em disputa',
  concluido: 'Concluído',
};
const ORDER_STATUS_PILL = {
  aguardando_envio: 'pill-paused',
  enviado: 'pill-neutral',
  em_transito: 'pill-neutral',
  saiu_para_entrega: 'pill-neutral',
  problema_entrega: 'pill-cancelled',
  entregue: 'pill-active',
  protecao: 'pill-active',
  em_disputa: 'pill-cancelled',
  concluido: 'pill-sold',
};
function orderPill(o){ return `<span class="pill ${ORDER_STATUS_PILL[o.orderStatus]||'pill-neutral'}">${ORDER_STATUS_LABEL[o.orderStatus]||o.orderStatus}</span>`; }
// Buyer-facing timeline (spec §"Interface do comprador"). em_disputa and
// problema_entrega are branch states rendered as callouts, not extra dots.
const TIMELINE_STEPS = [
  {key:'confirmada', label:'Compra confirmada'},
  {key:'aguardando_envio', label:'Aguardando envio'},
  {key:'enviado', label:'Enviado'},
  {key:'em_transito', label:'Em trânsito'},
  {key:'saiu_para_entrega', label:'Saiu para entrega'},
  {key:'entregue', label:'Entregue'},
  {key:'protecao', label:'Período de proteção'},
  {key:'concluido', label:'Concluído'},
];
const TIMELINE_INDEX = {
  aguardando_envio: 1, enviado: 2, em_transito: 3, saiu_para_entrega: 4,
  problema_entrega: 4, entregue: 5, protecao: 6, em_disputa: 6, concluido: 7,
};
const PROTECTION_WINDOW_MS = 48*60*60*1000;

const LISTING_STATUS_LABEL = {ativo:'Ativo',pausado:'Pausado',vendido:'Vendido',rascunho:'Rascunho',cancelado:'Cancelado'};
const LISTING_STATUS_PILL = {ativo:'pill-active',pausado:'pill-paused',vendido:'pill-sold',rascunho:'pill-draft',cancelado:'pill-cancelled'};

/* ---------- sellers / users ---------- */
const SELLERS = [
  {id:'joao', name:'João Pereira', city:'Porto Alegre', state:'RS', joined:'2023-03-14', rating:4.8, ratingCount:12, salesCount:12, purchasesCount:3, initials:'JP', color:'#1B3B2C', verified:true, bio:'Jogador amador há 9 anos, sempre trocando de equipamento. Costumo despachar em até 2 dias úteis.'},
  {id:'carla', name:'Carla Mendes', city:'São Paulo', state:'SP', joined:'2022-11-02', rating:4.9, ratingCount:27, salesCount:27, purchasesCount:9, initials:'CM', color:'#8A611A', verified:true, bio:'Vendo tacos seminovos de clientes da minha loja de fitting.'},
  {id:'rafael', name:'Rafael Souza', city:'Rio de Janeiro', state:'RJ', joined:'2024-01-20', rating:4.6, ratingCount:8, salesCount:8, purchasesCount:5, initials:'RS', color:'#2F6B4F', verified:false, bio:'Trocando de equipamento toda temporada, sempre com nota fiscal.'},
  {id:'marina', name:'Marina Costa', city:'Curitiba', state:'PR', joined:'2021-07-09', rating:5.0, ratingCount:41, salesCount:41, purchasesCount:14, initials:'MC', color:'#B3402A', verified:true, bio:'Instrutora de golfe. Vendo equipamentos testados em aula, sempre revisados.'},
  {id:'bruno', name:'Bruno Alves', city:'Belo Horizonte', state:'MG', joined:'2023-09-30', rating:4.7, ratingCount:15, salesCount:15, purchasesCount:6, initials:'BA', color:'#1B3B2C', verified:false, bio:'Colecionador de putters. Só vendo o que não uso mais.'},
  {id:'fernanda', name:'Fernanda Lima', city:'Florianópolis', state:'SC', joined:'2024-05-11', rating:4.9, ratingCount:6, salesCount:6, purchasesCount:2, initials:'FL', color:'#8A611A', verified:false, bio:'Comecei a jogar em 2023 e estou renovando o bag aos poucos.'},
];
SELLERS.forEach(s=>{ if(!s.email) s.email=s.id+'@exemplo.com'; if(!s.role) s.role='user'; if(!s.status) s.status='ativo'; });
function buildExtraUsers(){
  const d = n => new Date(Date.now()-n*86400000).toISOString().slice(0,10);
  const mk = (id,name,city,state,ago,color,extra) => Object.assign({id,name,city,state,joined:d(ago),rating:0,ratingCount:0,salesCount:0,purchasesCount:0,initials:name.split(' ').slice(0,2).map(w=>w[0]).join('').toUpperCase(),color,verified:false,bio:'',email:id+'@exemplo.com',role:'user',status:'ativo'},extra||{});
  return [
    mk('pedro','Pedro Nunes','Campinas','SP',48,'#2F6B4F'),
    mk('ana','Ana Ribeiro','Salvador','BA',33,'#B3402A'),
    mk('lucas','Lucas Martins','Brasília','DF',46,'#8A611A'),
    mk('helena','Helena Duarte','Porto Alegre','RS',3,'#1B3B2C'),
    mk('admin','Admin Gimme','Porto Alegre','RS',900,'#0D1F17',{role:'admin',email:'admin@exemplo.com',verified:true}),
  ];
}
function buildSeedReports(){
  const d = n => new Date(Date.now()-n*86400000).toISOString();
  return [
    {id:'DEN-003',productId:'t003',reporterId:'bruno',reason:'Suspeita de falsificação',text:'O número de série na foto não bate com o padrão da marca para esse modelo.',date:d(1),status:'aberta',resolution:null},
    {id:'DEN-002',productId:'b006',reporterId:'ana',reason:'Descrição não confere',text:'O anúncio fala em Pro V1, mas as fotos mostram bolas de outras linhas.',date:d(4),status:'aberta',resolution:null},
    {id:'DEN-001',productId:'s008',reporterId:'lucas',reason:'Preço abusivo',text:'Par muito usado por esse preço.',date:d(19),status:'resolvida',resolution:'arquivada',resolvedAt:d(18)},
  ];
}
const sellerById = id => (typeof STORE!=='undefined' && STORE ? STORE.users : SELLERS).find(s=>s.id===id);
function sellerLocation(id){ const s=sellerById(id); if(!s) return ''; return [s.city, s.state].filter(Boolean).join(', '); }
// Vendedor real que ainda não carregou (ou perfil apagado): a tela não pode quebrar.
function sellerOrPlaceholder(id){
  return sellerById(id) || {id, name:'Vendedor', initials:'?', color:'#1B3B2C', rating:0, ratingCount:0, salesCount:0, city:'', state:'', bio:'', verified:false, role:'user', joined:new Date().toISOString().slice(0,10)};
}

/* ---------- product imagery ----------
   Every listing shows a studio render cut out on transparency, sitting on one
   of seven pastel paper plates painted with CSS (so plates follow the theme).
   Files live next to the page in img/. */
const IMG = name => 'img/'+name+'.webp';
const PLATES = ['butter','mint','sky','blush','lilac','peach','sand'];
const ADDRESS = 'Vista de cima, no address';
const TACO_IMAGES = {
  'Driver':[['driver_a','Vista geral'],['driver_b',ADDRESS]],
  'Madeira':[['wood_a','Vista geral'],['wood_b',ADDRESS]],
  'Híbrido':[['hybrid_a','Vista geral'],['hybrid_b',ADDRESS]],
  'Ferro':[['iron_b','Jogo completo'],['iron_a','Cabeça e face'],['iron_c',ADDRESS]],
  'Wedge':[['wedge_a','Cabeça e face'],['wedge_b',ADDRESS]],
  'Putter':[['putter_a','Vista geral'],['putter_b',ADDRESS]],
  'Conjunto/Kit':[['kit_a','Conjunto completo'],['driver_a','Driver'],['iron_a','Ferros'],['putter_a','Putter']],
};
function plateFor(p){
  const s = String(p.id||p.model||p.brand||'gimme');
  let h = 7; for(let i=0;i<s.length;i++) h = (h*31 + s.charCodeAt(i))>>>0;
  return PLATES[h % PLATES.length];
}
function imageSetFor(p){
  if(p.category==='taco') return TACO_IMAGES[p.type] || TACO_IMAGES['Driver'];
  if(p.category==='bola'){
    if(/amarel/i.test(p.color||'')) return [['balls_yellow','Dúzia'],['ball_tee','Detalhe da bola']];
    if(Number(p.quantity)>=24) return [['balls_pile','Lote completo'],['balls_white','Detalhe do lote'],['ball_solo','Detalhe dos dimples']];
    return [['balls_white','Dúzia'],['ball_tee','Detalhe da bola'],['ball_solo','Detalhe dos dimples']];
  }
  const c = (p.color||'').toLowerCase();
  const k = /marrom|caramelo|bege/.test(c) ? 'shoes_brown' : /^preto|cinza|grafite/.test(c) ? 'shoes_black' : 'shoes_white';
  return [[k,'Par completo']];
}
function plateHtml(name, plate, opts){
  opts = opts||{};
  return `<span class="plate${opts.flip?' flip':''}" style="--plate:var(--plate-${plate})"><img src="${IMG(name)}" alt="${escapeHtml(opts.alt||'')}" loading="lazy" decoding="async"></span>`;
}
function photosForProduct(p){
  const plate = plateFor(p), flip = p.category==='taco' && p.hand==='Canhoto';
  return imageSetFor(p).map(([n,label])=> plateHtml(n, plate, {flip, alt:label}));
}
function generatedLabelsFor(p){ return imageSetFor(p).map(x=>x[1]); }
function photoCaption(p, i){
  const label = (p.photoLabels && p.photoLabels[i]) || '';
  const uploaded = /src="data:/.test(p.photos[i]||'');
  return label + (uploaded ? ' · foto enviada pelo vendedor' : ' · imagem ilustrativa (render 3D) neste protótipo');
}

const BRAND_COLOR = {
  TaylorMade:'#B3402A', Callaway:'#1B3B2C', Titleist:'#152A20', Ping:'#2F6B4F',
  Cobra:'#8A611A', Mizuno:'#1F4A37', Srixon:'#A9781F', FootJoy:'#1B3B2C', Nike:'#152A20',
};
const TACO_HEAD_KIND = {'Driver':'driver','Madeira':'wood','Híbrido':'hybrid','Ferro':'iron','Wedge':'wedge','Putter':'putter','Conjunto/Kit':'iron'};

/* ---------- products ---------- */
const __pidCounters = {};
function nextId(prefix){ __pidCounters[prefix] = (__pidCounters[prefix]||0)+1; return prefix+String(__pidCounters[prefix]).padStart(3,'0'); }
// Anúncio novo: usuário real ganha um id aleatório (o contador recomeça a cada
// carregamento e colidia com anúncios já gravados no banco); demo pula ids já usados.
function newProductId(prefix, sellerId){
  if(isRealUser(sellerId)) return prefix+'-'+crypto.randomUUID();
  let id;
  do { id = nextId(prefix); } while(STORE.products.some(p=>p.id===id));
  return id;
}

function mkTaco(f){
  const id = nextId('t');
  const p = Object.assign({
    id, category:'taco', status:'ativo', offersAccepted:true,
    headcover:false, customizations:null, year:null, setInfo:null,
  }, f);
  p._brandColor = BRAND_COLOR[p.brand]||'#1B3B2C';
  p.condition = p.headCondition;
  p.location = sellerLocation(p.sellerId);
  return p;
}
function mkBola(f){
  const id = nextId('b');
  const p = Object.assign({ id, category:'bola', status:'ativo', offersAccepted:false }, f);
  p._brandColor = BRAND_COLOR[p.brand]||'#1B3B2C';
  p.condition = p.ballCondition;
  p.location = sellerLocation(p.sellerId);
  return p;
}
function mkSapato(f){
  const id = nextId('s');
  const p = Object.assign({ id, category:'sapato', status:'ativo', offersAccepted:true }, f);
  p._brandColor = BRAND_COLOR[p.brand]||'#1B3B2C';
  p.condition = p.shoeCondition;
  p.location = sellerLocation(p.sellerId);
  return p;
}

const TACOS = [
  mkTaco({brand:'TaylorMade', model:'Stealth 2', type:'Driver', headCategory:'Players Distance', loft:'10.5°', hand:'Destro', flex:'Stiff', length:'45.5"', shaftMaterial:'Grafite', headCondition:'Muito bom', shaftCondition:'Excelente', gripCondition:'Bom', headcover:true, price:1850, sellerId:'joao', year:2023, description:'Driver Stealth 2 comprado em 2023, sempre guardado com headcover. Poucas marcas de uso na face, performance excelente. Vendo porque troquei de marca no fitting.'}),
  mkTaco({brand:'Callaway', model:'Paradym', type:'Driver', headCategory:'Players Distance', loft:'9°', hand:'Canhoto', flex:'Regular', length:'45.75"', shaftMaterial:'Grafite', headCondition:'Excelente', shaftCondition:'Excelente', gripCondition:'Excelente', headcover:true, price:2100, sellerId:'carla', year:2023, description:'Driver canhoto, praticamente novo, usei em 6 rodadas. Grip original sem sinais de uso.'}),
  mkTaco({brand:'Titleist', model:'TSi3', type:'Driver', headCategory:'Players', loft:'8.5°', hand:'Destro', flex:'X-Stiff', length:'45"', shaftMaterial:'Grafite', headCondition:'Bom', shaftCondition:'Muito bom', gripCondition:'Bom', headcover:true, price:2450, sellerId:'rafael', year:2022, description:'TSi3 com ajuste de peso SureFit original. Algumas marcas de uso na coroa, sem impacto na performance.'}),
  mkTaco({brand:'Ping', model:'G430', type:'Madeira', headCategory:'Game Improvement', loft:'15°', hand:'Destro', flex:'Stiff', length:'43"', shaftMaterial:'Grafite', headCondition:'Muito bom', shaftCondition:'Muito bom', gripCondition:'Bom', headcover:true, price:1200, sellerId:'marina', year:2023, description:'Madeira 3 (fairway wood) G430, muito estável, ótima para quem busca mais distância do fairway.'}),
  mkTaco({brand:'Cobra', model:'Aerojet', type:'Híbrido', headCategory:'Game Improvement', loft:'22°', hand:'Destro', flex:'Regular', length:'40"', shaftMaterial:'Grafite', headCondition:'Bom', shaftCondition:'Bom', gripCondition:'Usado', headcover:false, price:780, sellerId:'bruno', year:2023, description:'Híbrido 4H Aerojet, bom substituto para ferro longo. Grip já pede troca, por isso o preço mais baixo.'}),
  mkTaco({brand:'Mizuno', model:'JPX923 Hot Metal', type:'Ferro', headCategory:'Game Improvement', loft:null, hand:'Destro', flex:'Regular', length:'Padrão', shaftMaterial:'Aço', headCondition:'Muito bom', shaftCondition:'Muito bom', gripCondition:'Bom', setInfo:'Jogo 5-PW (6 tacos)', price:3200, sellerId:'marina', year:2022, description:'Jogo completo 5 ao PW, hastes de aço dynamic gold. Excelente sensação de toque, muito bem cuidados.'}),
  mkTaco({brand:'TaylorMade', model:'P790', type:'Ferro', headCategory:'Players Distance', loft:null, hand:'Canhoto', flex:'Stiff', length:'Padrão +0.5"', shaftMaterial:'Aço', headCondition:'Excelente', shaftCondition:'Excelente', gripCondition:'Excelente', setInfo:'Jogo 4-PW (7 tacos)', price:4100, sellerId:'carla', year:2023, description:'P790 canhoto, jogo revisado por fitter, hastes +0.5" polegada. Estojo de couro incluso.'}),
  mkTaco({brand:'Titleist', model:'Vokey SM9', type:'Wedge', headCategory:'Players', loft:'56°', hand:'Destro', flex:'Wedge', length:'35"', shaftMaterial:'Aço', headCondition:'Muito bom', shaftCondition:'Muito bom', gripCondition:'Bom', headcover:false, price:650, sellerId:'joao', year:2022, description:'Vokey SM9 56° com grind S, ótimo para bunker e chip. Grooves ainda bem definidos.'}),
  mkTaco({brand:'Callaway', model:'Jaws Raw', type:'Wedge', headCategory:'Players', loft:'60°', hand:'Destro', flex:'Wedge', length:'34.5"', shaftMaterial:'Aço', headCondition:'Bom', shaftCondition:'Bom', gripCondition:'Usado', headcover:false, price:580, sellerId:'rafael', year:2022, description:'Wedge de acabamento raw, já com pátina de ferrugem proposital (característica do modelo).'}),
  mkTaco({brand:'Ping', model:'Anser', type:'Putter', headCategory:'Blade', loft:'3°', hand:'Destro', flex:null, length:'34"', shaftMaterial:'Aço', headCondition:'Muito bom', shaftCondition:'Muito bom', gripCondition:'Excelente', headcover:true, price:890, sellerId:'bruno', year:2021, description:'Putter clássico Anser, grip trocado recentemente. Toque macio, ótimo para greens rápidos.'}),
  mkTaco({brand:'Srixon', model:'ZX5', type:'Ferro', headCategory:'Game Improvement', loft:null, hand:'Destro', flex:'Regular', length:'Padrão', shaftMaterial:'Aço', headCondition:'Bom', shaftCondition:'Bom', gripCondition:'Bom', setInfo:'Jogo 5-PW (6 tacos)', price:2800, sellerId:'fernanda', year:2021, description:'Jogo Srixon ZX5, boa tolerância a erro, ideal para quem está evoluindo o handicap.'}),
  mkTaco({brand:'Cobra', model:'King Forged Tec', type:'Ferro', headCategory:'Players Distance', loft:null, hand:'Canhoto', flex:'Stiff', length:'Padrão', shaftMaterial:'Aço', headCondition:'Excelente', shaftCondition:'Excelente', gripCondition:'Muito bom', setInfo:'Jogo 4-PW (7 tacos)', price:3600, sellerId:'marina', year:2023, description:'Forjados canhoto, sensação de toque premium. Poucas voltas de uso, muito bem conservados.'}),
  mkTaco({brand:'TaylorMade', model:'Kit Iniciante RBZ', type:'Conjunto/Kit', headCategory:'Super Game Improvement', loft:null, hand:'Destro', flex:'Regular', length:'Padrão', shaftMaterial:'Grafite', headCondition:'Bom', shaftCondition:'Bom', gripCondition:'Bom', setInfo:'Conjunto completo (driver, madeira, híbrido, ferros 6-SW, putter + bag)', price:1500, sellerId:'fernanda', year:2022, description:'Kit completo ideal para quem está começando: driver, madeira, híbrido, ferros e putter, com bag inclusa.'}),
  mkTaco({brand:'Ping', model:'G425', type:'Híbrido', headCategory:'Game Improvement', loft:'19°', hand:'Destro', flex:'Stiff', length:'39.5"', shaftMaterial:'Grafite', headCondition:'Bom', shaftCondition:'Muito bom', gripCondition:'Bom', headcover:true, price:950, sellerId:'joao', year:2022, status:'pausado', description:'Híbrido 3H G425, muito versátil. Pausei o anúncio enquanto decido se fico com ele. Mande uma pergunta que respondo rápido.'}),
  mkTaco({brand:'Mizuno', model:'ST-Z 220', type:'Driver', headCategory:'Players Distance', loft:'10.5°', hand:'Canhoto', flex:'Regular', length:'45.5"', shaftMaterial:'Grafite', headCondition:'Muito bom', shaftCondition:'Muito bom', gripCondition:'Muito bom', headcover:true, price:1650, sellerId:'rafael', year:2022, description:'Driver canhoto muito estável, som de impacto agradável. Vendo por upgrade de modelo.'}),
  mkTaco({brand:'Cobra', model:'King Speedzone', type:'Ferro', headCategory:'Game Improvement', loft:null, hand:'Destro', flex:'Regular', length:'Padrão', shaftMaterial:'Grafite', headCondition:'Bom', shaftCondition:'Bom', gripCondition:'Usado', setInfo:'Jogo 6-PW (5 tacos)', price:2200, sellerId:'joao', year:2020, status:'rascunho', description:''}),
  mkTaco({brand:'Callaway', model:'Rogue ST Max', type:'Driver', headCategory:'Super Game Improvement', loft:'9°', hand:'Destro', flex:'Stiff', length:'45.75"', shaftMaterial:'Grafite', headCondition:'Muito bom', shaftCondition:'Muito bom', gripCondition:'Bom', headcover:true, price:1780, sellerId:'joao', year:2022, status:'vendido', description:'Driver Rogue ST Max, muito perdoador. Vendido, obrigado pelo interesse!'}),
];

const BOLAS = [
  mkBola({brand:'Titleist', model:'Pro V1', quantity:12, ballCondition:'Pouco usadas', color:'Branca', price:120, sellerId:'joao', description:'Dúzia de Pro V1 usadas em 1 a 2 rodadas cada, sem cortes ou marcas profundas.'}),
  mkBola({brand:'Titleist', model:'Pro V1x', quantity:12, ballCondition:'Usadas', color:'Branca', price:95, sellerId:'carla', description:'Dúzia Pro V1x recuperadas de lago, boa condição geral, ótimas para treino ou jogo casual.'}),
  mkBola({brand:'Callaway', model:'Chrome Soft', quantity:12, ballCondition:'Novas', color:'Branca', price:140, sellerId:'rafael', description:'Sobra de compra em quantidade, dúzia lacrada, nunca jogada.'}),
  mkBola({brand:'TaylorMade', model:'TP5', quantity:12, ballCondition:'Pouco usadas', color:'Branca', price:110, sellerId:'marina', description:'TP5 usadas em rodadas de aula, ótimo estado, poucas marcas de grama.'}),
  mkBola({brand:'Srixon', model:'Z-Star', quantity:24, ballCondition:'Usadas', color:'Branca', price:150, sellerId:'fernanda', description:'Lote de 24 bolas recuperadas, boa opção para quem treina bastante e não quer gastar com bola nova.'}),
  mkBola({brand:'Titleist', model:'Pro V1 (lote misto)', quantity:50, ballCondition:'Muito usadas', color:'Variada', price:180, sellerId:'bruno', description:'Lote grande para prática em campo de treino, mistura de Pro V1 e Pro V1x de anos variados.'}),
  mkBola({brand:'Srixon', model:'Soft Feel', quantity:12, ballCondition:'Pouco usadas', color:'Amarela', price:70, sellerId:'joao', description:'Dúzia amarela, alta visibilidade, poucas rodadas de uso.'}),
  mkBola({brand:'Callaway', model:'Supersoft', quantity:12, ballCondition:'Novas', color:'Branca', price:130, sellerId:'fernanda', description:'Caixa fechada, ganhei de presente e já tenho outra marca preferida.'}),
];

const SAPATOS = [
  mkSapato({brand:'FootJoy', model:'Pro SL', size:42, color:'Branco', shoeCondition:'Muito bom', price:450, sellerId:'joao', description:'Sapato sem cravos (spikeless), muito confortável, usado em cerca de 20 rodadas.'}),
  mkSapato({brand:'FootJoy', model:'Fury', size:41, color:'Preto', shoeCondition:'Excelente', price:520, sellerId:'carla', description:'Modelo com cravos removíveis, pouquíssimo uso, solado praticamente intacto.'}),
  mkSapato({brand:'Nike', model:'Air Zoom Victory', size:43, color:'Cinza', shoeCondition:'Bom', price:380, sellerId:'rafael', description:'Confortável e leve, algumas marcas de grama no cabedal mas em ótimo estado de uso.'}),
  mkSapato({brand:'Nike', model:'React Infinity Golf', size:40, color:'Branco/Azul', shoeCondition:'Muito bom', price:410, sellerId:'marina', description:'Ótimo amortecimento para quem caminha bastante o campo. Poucos sinais de uso.'}),
  mkSapato({brand:'FootJoy', model:'DNA Helix', size:44, color:'Branco', shoeCondition:'Novo', price:600, sellerId:'joao', status:'vendido', description:'Sapato topo de linha, usado apenas uma vez para testar o caimento. Vendido!'}),
  mkSapato({brand:'Callaway', model:'Coronado', size:42, color:'Marrom', shoeCondition:'Bom', price:320, sellerId:'bruno', description:'Estilo mais casual, ótimo para quem quer um sapato de golfe discreto no dia a dia.'}),
  mkSapato({brand:'FootJoy', model:'Premiere Series', size:39, color:'Preto/Branco', shoeCondition:'Excelente', price:550, sellerId:'fernanda', description:'Linha premium em couro, cuidado com produto próprio para couro, estado impecável.'}),
  mkSapato({brand:'Nike', model:'Infinity Pro 2', size:43, color:'Branco', shoeCondition:'Usado', price:300, sellerId:'rafael', description:'Já rodou bastante campo, ainda com boa aderência, preço reflete o uso.'}),
];

const ALL_PRODUCTS = [...TACOS, ...BOLAS, ...SAPATOS];
ALL_PRODUCTS.forEach(p=>{
  p.photos = photosForProduct(p);
  p.photoLabels = generatedLabelsFor(p);
  if(!p.createdAt){
    const daysAgo = Math.floor(Math.random()*50)+1;
    const d = new Date(); d.setDate(d.getDate()-daysAgo);
    p.createdAt = d.toISOString();
  }
});
const productById = id => (STORE?STORE.products:ALL_PRODUCTS).find(p=>p.id===id);

/* ---------- questions (seed) ---------- */
const QUESTIONS = {
  t001: [
    {id:'q1', buyer:'Bruno Alves', text:'Esse shaft é original de fábrica?', answer:'Sim, é o shaft original que veio com o taco, nunca troquei.', date:'2026-08-20'},
    {id:'q2', buyer:'Fernanda Lima', text:'Aceita retirada em mãos em Porto Alegre?', answer:null, date:'2026-08-28'},
  ],
  t006: [
    {id:'q3', buyer:'Rafael Souza', text:'O jogo vem com o ferro 4 também ou só a partir do 5?', answer:'Vem só a partir do 5 até o PW, 6 tacos ao todo.', date:'2026-08-15'},
  ],
  b002: [
    {id:'q4', buyer:'João Pereira', text:'As bolas têm corte ou só marcas de grama?', answer:null, date:'2026-08-30'},
  ],
};

/* ---------- offers (seed) ---------- */
const OFFERS = [
  {id:'o1', productId:'t008', buyerId:'bruno', buyerName:'Bruno Alves', amount:560, status:'pendente', date:'2026-08-29', message:'Fecho na hora se aceitar R$ 560.'},
];

/* ---------- orders (seed) ----------
   Built as a function (not a static array) so every timestamp is computed
   relative to Date.now() at load/reset time — a hardcoded date would drift
   out of sync with the 48h buyer-protection window and the Correios mock's
   elapsed-time journey the moment real time moves past it. */
function buildSeedOrders(){
  const now = Date.now();
  const h = n => new Date(now - n*3600000).toISOString();
  const d = n => new Date(now - n*86400000).toISOString().slice(0,10);
  return [
    // Oldest, fully wrapped up: shipped, delivered, buyer confirmed, payment released.
    {id:'PED-10199', productId:'t017', buyerId:'carla', sellerId:'joao', price:1780, freight:52, date:d(10),
      addressStreet:'Av. Paulista, 900', addressCity:'São Paulo', addressState:'SP', payment:'Cartão de crédito',
      deliveryMethod:'correios', trackingCode:'AA100199BR', shippedAt:h(216), lastCheckedAt:h(163),
      trackingStatus:TRACKING_STATUS.ENTREGUE, trackingRaw:'Objeto entregue ao destinatário',
      trackingHistory:[
        {status:'ENVIADO', rawStatus:'Objeto postado', at:h(216)},
        {status:'EM_TRANSITO', rawStatus:'Objeto em trânsito - por favor aguarde', at:h(195)},
        {status:'SAIU_PARA_ENTREGA', rawStatus:'Objeto saiu para entrega ao destinatário', at:h(168)},
        {status:'ENTREGUE', rawStatus:'Objeto entregue ao destinatário', at:h(163)},
      ],
      deliveredAt:h(163), protectionDeadline:h(163-48),
      orderStatus:'concluido', paymentReleasedAt:h(140), paymentReleaseReason:'confirmado_comprador'},
    // Mid-flight: shipped a couple of days ago, currently in transit — the
    // periodic poll will naturally advance this one the longer it's viewed.
    {id:'PED-10231', productId:'b005', buyerId:'joao', sellerId:'fernanda', price:150, freight:28, date:d(4),
      addressStreet:'Rua dos Andradas, 500', addressCity:'Porto Alegre', addressState:'RS', payment:'PIX',
      deliveryMethod:'correios', trackingCode:'AA100231BR', shippedAt:h(60), lastCheckedAt:h(38),
      trackingStatus:TRACKING_STATUS.EM_TRANSITO, trackingRaw:'Objeto em trânsito - por favor aguarde',
      trackingHistory:[
        {status:'ENVIADO', rawStatus:'Objeto postado', at:h(60)},
        {status:'EM_TRANSITO', rawStatus:'Objeto em trânsito - por favor aguarde', at:h(38)},
      ],
      orderStatus:'em_transito'},
    // Delivered ~20h ago: buyer protection window is live and interactive.
    {id:'PED-10248', productId:'t011', buyerId:'joao', sellerId:'marina', price:2800, freight:45, date:d(2),
      addressStreet:'Rua dos Andradas, 500', addressCity:'Porto Alegre', addressState:'RS', payment:'Cartão de crédito',
      deliveryMethod:'correios', trackingCode:'AA100248BR', shippedAt:h(46), lastCheckedAt:h(20),
      trackingStatus:TRACKING_STATUS.ENTREGUE, trackingRaw:'Objeto entregue ao destinatário',
      trackingHistory:[
        {status:'ENVIADO', rawStatus:'Objeto postado', at:h(46)},
        {status:'EM_TRANSITO', rawStatus:'Objeto em trânsito - por favor aguarde', at:h(34)},
        {status:'SAIU_PARA_ENTREGA', rawStatus:'Objeto saiu para entrega ao destinatário', at:h(22)},
        {status:'ENTREGUE', rawStatus:'Objeto entregue ao destinatário', at:h(20)},
      ],
      deliveredAt:h(20), protectionDeadline:new Date(new Date(h(20)).getTime()+PROTECTION_WINDOW_MS).toISOString(),
      orderStatus:'protecao'},
    // Freshest order, still awaiting shipment. Buyer's delivery address is in
    // the same city as the seller (João) — a good default demo of the
    // local-delivery-vs-Correios choice a seller has to make.
    {id:'PED-10260', productId:'s005', buyerId:'rafael', sellerId:'joao', price:600, freight:32, date:d(0.25),
      addressStreet:'Av. Ipiranga, 40', addressCity:'Porto Alegre', addressState:'RS', payment:'PIX',
      deliveryMethod:null, trackingCode:null, shippedAt:null, lastCheckedAt:null,
      trackingStatus:null, trackingRaw:null, trackingHistory:[],
      deliveredAt:null, protectionDeadline:null,
      orderStatus:'aguardando_envio'},
  ];
}

function photoLabelsFor(p){
  if(p.category==='taco') return ['Vista geral','Cabeça','Face','Solado','Shaft','Grip'];
  if(p.category==='bola') return ['Embalagem','Detalhe da bola','Estojo completo'];
  return ['Lateral','Sola','Cabedal','Par completo'];
}

/* ============================================================
   SUPABASE — helpers
   ============================================================ */
function isRealUser(userId){
  return !!(userId && !SELLERS.find(s => s.id === userId));
}
/* ---------- Sanitização de dados vindos do banco ----------
   Tudo que outro usuário escreveu (anúncio, perfil, oferta, pedido) passa por
   aqui antes de virar HTML. Caracteres que abrem tag ou fecham atributo viram
   sinais parecidos (ex.: 44.5" vira 44.5″), então nenhum texto consegue injetar
   HTML mesmo onde o template esquece o escapeHtml. Fotos são guardadas como
   HTML; só aceitamos <img> com origem conhecida e reconstruímos o trecho. */
const NEUTRAL_CHARS = {'<':'‹','>':'›','"':'″',"'":'’','`':'ˋ'};
function neutralizeText(v){ return String(v).replace(/[<>"'`]/g, c=>NEUTRAL_CHARS[c]); }
function deepNeutralize(v, depth){
  depth = depth||0;
  if(depth>8) return null;
  if(typeof v==='string') return neutralizeText(v);
  if(Array.isArray(v)) return v.map(x=>deepNeutralize(x, depth+1));
  if(v && typeof v==='object'){
    const out = {};
    for(const k of Object.keys(v)){ if(k==='__proto__'||k==='constructor'||k==='prototype') continue; out[k] = deepNeutralize(v[k], depth+1); }
    return out;
  }
  return v;
}
const SAFE_IMG_SRC = /^(?:data:image\/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+\/=]+|img\/[a-z0-9_-]+\.webp|https:\/\/twgwikobhfzgiavxqxnh\.supabase\.co\/storage\/v1\/object\/public\/product-photos\/[A-Za-z0-9._\/-]+)$/;
const SAFE_ID = /^[A-Za-z0-9_-]{1,60}$/;
const SAFE_COLOR = /^#[0-9A-Fa-f]{6}$/;
function safePhotoHtml(html){
  if(typeof html!=='string') return null;
  const src = (html.match(/<img[^>]*\ssrc="([^"]*)"/)||[])[1];
  if(!src || !SAFE_IMG_SRC.test(src)) return null;
  const alt = (html.match(/<img[^>]*\salt="([^"]*)"/)||[])[1] || '';
  const flip = /class="plate[^"]*\bflip\b/.test(html);
  const plate = (html.match(/--plate:var\(--plate-([a-z0-9-]{1,20})\)/)||[])[1];
  return `<span class="plate${flip?' flip':''}"${plate?` style="--plate:var(--plate-${plate})"`:''}><img src="${src}" alt="${escapeHtml(neutralizeText(alt))}" loading="lazy" decoding="async"></span>`;
}
function sanitizeDbProduct(row){
  if(!row || !SAFE_ID.test(String(row.id||''))) return null;
  const raw = (row.data && typeof row.data==='object') ? row.data : {};
  const photos = Array.isArray(raw.photos) ? raw.photos.map(safePhotoHtml).filter(Boolean) : [];
  const clean = deepNeutralize({...raw, photos: [], photoUploads: {}});
  const p = {...clean, id: row.id, sellerId: SAFE_ID.test(String(row.seller_id||'')) || /^[0-9a-f-]{36}$/.test(row.seller_id||'') ? row.seller_id : null, status: row.status, price: Number(row.price)||0};
  p.photos = photos.length ? photos : photosForProduct(p);
  if(!Array.isArray(p.photoLabels)) p.photoLabels = [];
  // Sem createdAt no JSON a ordenação da busca quebrava a tela inteira.
  if(typeof p.createdAt!=='string' || !p.createdAt) p.createdAt = typeof row.created_at==='string' ? row.created_at : '';
  return p;
}
function sanitizeDbRecord(data){
  const d = deepNeutralize(data && typeof data==='object' ? data : {});
  if(d.id && !SAFE_ID.test(String(d.id))) return null;
  return d;
}
function sbProfileToUser(p){
  const name = neutralizeText(p.name||'Usuário');
  return {
    id: p.id, name, email: p.email||'',
    city: neutralizeText(p.city||''), state: neutralizeText(p.state||'').slice(0,2), bio: neutralizeText(p.bio||''),
    rating: Number(p.avg_rating||p.rating)||0, ratingCount: Number(p.rating_count)||0,
    salesCount: Number(p.sales_count)||0, purchasesCount: Number(p.purchases_count)||0,
    initials: (String(p.initials||'').replace(/[^\p{L}\p{N}]/gu,'').slice(0,3)) || initialsOf(name),
    color: SAFE_COLOR.test(p.color||'') ? p.color : '#1B3B2C', verified: p.verified===true,
    role: p.role==='admin' ? 'admin' : 'user',
    joined: p.joined||new Date().toISOString().slice(0,10),
  };
}
function googleIcon(){
  return `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
  </svg>`;
}

/* ---------- Login com Google via Google Identity Services ----------
   O botão oficial do Google faz o login dentro do próprio site, então a tela
   do Google mostra gimmegolf.com.br em vez do domínio do Supabase. O token
   recebido vai para o Supabase com signInWithIdToken. Se o script do Google
   não carregar, o botão antigo (redirect OAuth via Supabase) continua visível. */
const GOOGLE_CLIENT_ID = '802310665926-1r1arn0omlpg6a60dhsblmm9tu75qq0o.apps.googleusercontent.com';
let _gsiLoad = null;
let _gsiMountSeq = 0;
let gsiNextCandidate = '/';
let pendingGoogleNext = null;
function safeNextPath(n){ return (typeof n==='string' && n.startsWith('/') && !n.startsWith('//')) ? n : '/'; }
function loadGsi(){
  if(window.google?.accounts?.id) return Promise.resolve();
  if(!_gsiLoad){
    _gsiLoad = new Promise((resolve, reject)=>{
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.onload = resolve;
      s.onerror = ()=>{ _gsiLoad = null; reject(new Error('gsi load failed')); };
      document.head.appendChild(s);
    });
  }
  return _gsiLoad;
}
async function sha256Hex(str){
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf)).map(b=>b.toString(16).padStart(2,'0')).join('');
}
async function mountGoogleButtons(){
  const seq = ++_gsiMountSeq;
  if(!document.querySelector('[data-gsi]:not([data-gsi-active])')) return;
  try{ await loadGsi(); }catch(e){ return; }
  const rawNonce = crypto.randomUUID() + crypto.randomUUID();
  const hashedNonce = await sha256Hex(rawNonce);
  // Outro render aconteceu enquanto esperávamos: ele monta os botões.
  if(seq !== _gsiMountSeq) return;
  const wraps = document.querySelectorAll('[data-gsi]:not([data-gsi-active])');
  if(!wraps.length) return;
  window.google.accounts.id.initialize({
    client_id: GOOGLE_CLIENT_ID,
    nonce: hashedNonce,
    callback: (resp)=>handleGoogleCredential(resp, rawNonce),
    ux_mode: 'popup',
    auto_select: false,
    itp_support: true,
    use_fedcm_for_button: true,
  });
  wraps.forEach(wrap=>{
    if(!wrap.isConnected) return;
    const slot = wrap.querySelector('[data-gsi-slot]');
    const fallback = wrap.querySelector('.btn-google');
    const width = Math.max(200, Math.min(400, Math.floor(wrap.clientWidth || 320)));
    wrap.dataset.gsiActive = '1';
    gsiNextCandidate = safeNextPath(wrap.dataset.gsi);
    window.google.accounts.id.renderButton(slot, {
      type:'standard', theme:'outline', size:'large', text:'continue_with',
      shape:'rectangular', logo_alignment:'center', width, locale:'pt-BR',
    });
    slot.hidden = false;
    if(fallback) fallback.hidden = true;
  });
}
async function handleGoogleCredential(resp, rawNonce){
  pendingGoogleNext = gsiNextCandidate || '/';
  const {error} = await sb.auth.signInWithIdToken({ provider:'google', token: resp.credential, nonce: rawNonce });
  if(error){
    pendingGoogleNext = null;
    console.error('Google signInWithIdToken:', error);
    toast('Erro ao entrar com o Google: '+error.message);
  }
  // Sucesso: onAuthStateChange (SIGNED_IN) cria o perfil, carrega os dados e redireciona.
}

async function signInWithGoogle(next){
  const {error} = await sb.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin + (next ? '?next='+encodeURIComponent(next) : ''),
      queryParams: { prompt: 'select_account' },
    },
  });
  if(error) toast('Erro ao entrar com o Google: '+error.message);
}

async function ensureGoogleProfile(user){
  // Verifica se o perfil já existe
  const {data: existing} = await sb.from('profiles').select('id').eq('id', user.id).single();
  if(existing) return true;

  // Novo usuário Google: cria perfil com dados do provider
  const meta = user.user_metadata || {};
  const name = meta.full_name || meta.name || (user.email || '').split('@')[0];
  const colors = ['#1B3B2C','#8A611A','#2F6B4F','#B3402A'];
  const profile = {
    id: user.id,
    name,
    email: user.email || '',
    city: typeof meta.city==='string' ? meta.city.slice(0,80) : '',
    state: BR_STATES.includes(meta.state) ? meta.state : '',
    bio: '',
    rating: 0, rating_count: 0, sales_count: 0, purchases_count: 0,
    initials: name.split(' ').filter(Boolean).slice(0,2).map(w=>w[0]).join('').toUpperCase() || '?',
    color: colors[Math.floor(Math.random()*colors.length)],
    verified: false,
    email_confirmed: true,
    joined: new Date().toISOString().slice(0,10),
  };
  const {error} = await sb.from('profiles').insert(profile);
  if(error){ console.warn('Erro ao criar perfil Google:', error); return false; }
  return true;
}

// e-mail e telefone não são legíveis pela API; o e-mail do próprio usuário vem da sessão.
const PROFILE_PUBLIC_COLUMNS = 'id,name,city,state,bio,rating,rating_count,avg_rating,sales_count,purchases_count,initials,color,verified,joined,created_at,role,status';
async function loadSupabaseUser(user){
  const {data: profile} = await sb.from('profiles').select(PROFILE_PUBLIC_COLUMNS).eq('id', user.id).single();
  if(!profile) return false;
  const userObj = sbProfileToUser({...profile, email: user.email || ''});
  const idx = STORE.users.findIndex(u => u.id === profile.id);
  if(idx >= 0) STORE.users[idx] = userObj; else STORE.users.push(userObj);
  STORE.currentUserId = profile.id;
  saveState();
  return true;
}
async function loadSupabaseProducts(){
  const {data} = await sb.from('products').select('*');
  if(!data || !data.length) return;
  const sbIds = new Set(data.map(p => p.id));
  const demoProds = STORE.products.filter(p => !sbIds.has(p.id));
  const realProds = data.map(sanitizeDbProduct).filter(Boolean);
  STORE.products = [...realProds, ...demoProds];
  await loadSellerProfiles([...new Set(realProds.map(p=>p.sellerId).filter(Boolean))]);
  // Localização vem do perfil atual do vendedor (o anúncio guardava uma cópia
  // do momento da publicação, muitas vezes vazia).
  realProds.forEach(p=>{ const loc = sellerLocation(p.sellerId); if(loc) p.location = loc; else if(!/[\p{L}\p{N}]/u.test(p.location||'')) p.location = ''; });
}
// Perfis públicos de quem tem anúncio real: sem isso a página do produto de
// outro vendedor não tinha nome, nota nem cidade para mostrar.
async function loadSellerProfiles(ids){
  ids = ids.filter(id => id !== STORE.currentUserId && /^[0-9a-f-]{36}$/.test(id));
  if(!ids.length) return;
  const {data, error} = await sb.from('profiles').select(PROFILE_PUBLIC_COLUMNS).in('id', ids);
  if(error || !Array.isArray(data)) return;
  data.forEach(row=>{
    const u = sbProfileToUser(row);
    u.email = '';
    const idx = STORE.users.findIndex(x=>x.id===u.id);
    if(idx>=0) STORE.users[idx] = u; else STORE.users.push(u);
  });
}
// Perguntas dos anúncios reais ficam na tabela questions. O RLS mostra a todos
// as respondidas; as pendentes só para quem perguntou e para o vendedor.
async function loadSupabaseQuestions(){
  const realIds = STORE.products.filter(p=>isRealUser(p.sellerId)).map(p=>p.id);
  if(!realIds.length) return;
  const {data, error} = await sb.from('questions').select('id,product_id,buyer_id,buyer_name,text,answer,created_at').in('product_id', realIds);
  if(error || !Array.isArray(data)) return;
  realIds.forEach(pid=>{ STORE.questions[pid] = []; });
  data.forEach(row=>{
    if(!SAFE_ID.test(String(row.product_id||'')) || !SAFE_ID.test(String(row.id||''))) return;
    (STORE.questions[row.product_id] = STORE.questions[row.product_id] || []).push(sbQuestionToLocal(row));
  });
}
function sbQuestionToLocal(row){
  return {
    id: String(row.id), buyerId: row.buyer_id||null,
    buyer: neutralizeText(row.buyer_name||'Comprador'), text: neutralizeText(row.text||''),
    answer: row.answer ? neutralizeText(row.answer) : null,
    date: String(row.created_at||new Date().toISOString()).slice(0,10),
  };
}
async function loadUserOrders(){
  if(!STORE.currentUserId) return;
  const uid = STORE.currentUserId;
  const {data} = await sb.from('orders').select('*').or(`buyer_id.eq.${uid},seller_id.eq.${uid}`);
  if(!data || !data.length) return;
  const sbIds = new Set(data.map(o => o.id));
  const demoOrders = STORE.orders.filter(o => !sbIds.has(o.id));
  STORE.orders = [...data.map(o => sanitizeDbRecord(o.data)).filter(Boolean), ...demoOrders];
}
async function loadUserOffers(){
  if(!STORE.currentUserId) return;
  const uid = STORE.currentUserId;
  const {data} = await sb.from('offers').select('*').or(`buyer_id.eq.${uid},seller_id.eq.${uid}`);
  if(!data || !data.length) return;
  const sbIds = new Set(data.map(o => o.id));
  const demoOffers = STORE.offers.filter(o => !sbIds.has(o.id));
  STORE.offers = [...data.map(o => sanitizeDbRecord(o.data)).filter(Boolean), ...demoOffers];
}
async function loadUserFavorites(){
  if(!STORE.currentUserId) return;
  const {data} = await sb.from('favorites').select('product_id').eq('user_id', STORE.currentUserId);
  if(data){ STORE.favorites = data.map(f => f.product_id).filter(id => SAFE_ID.test(String(id))); saveState(); }
}
async function syncOfferToSupabase(offer, productId){
  if(!isRealUser(STORE.currentUserId)) return;
  const p = productById(productId);
  await sb.from('offers').upsert({
    id: offer.id, product_id: productId,
    buyer_id: offer.buyerId, seller_id: p ? p.sellerId : null,
    data: offer,
  });
}

/* ============================================================
   STORE — in-memory state + per-viewer localStorage persistence
   ============================================================ */
const STORE_KEY = 'ggs_state_v4';
// STORE is declared at the top of the script to avoid TDZ issues.

function freshState(){
  const q = {};
  Object.keys(QUESTIONS).forEach(k=>{ q[k] = QUESTIONS[k].map(x=>({...x})); });
  return {
    currentUserId: null,
    favorites: [],
    products: ALL_PRODUCTS.map(p=>({...p, photos:[...p.photos]})),
    questions: q,
    offers: OFFERS.map(o=>({...o})),
    orders: buildSeedOrders(),
    users: [...SELLERS.map(s=>({...s})), ...buildExtraUsers()],
    reports: buildSeedReports(),
    adminLog: [],
    settings: {feeRate: 0.10},
    fittingDraft: null,
    fittingProfile: null,
    fittingAlert: false,
  };
}
function saveState(){
  try{ localStorage.setItem(STORE_KEY, JSON.stringify(STORE)); }catch(e){ /* storage unavailable — continue in-memory */ }
}
function loadState(){
  try{
    const raw = localStorage.getItem(STORE_KEY);
    if(!raw) return null;
    const parsed = JSON.parse(raw);
    if(!parsed || !Array.isArray(parsed.products)) return null;
    return parsed;
  }catch(e){ return null; }
}
function initStore(){
  STORE = loadState() || freshState();
  if(STORE.fittingDraft===undefined) STORE.fittingDraft = null;
  if(STORE.fittingProfile===undefined) STORE.fittingProfile = null;
  if(STORE.fittingAlert===undefined) STORE.fittingAlert = false;
  if(!STORE.reports) STORE.reports = buildSeedReports();
  if(!STORE.adminLog) STORE.adminLog = [];
  if(!STORE.settings) STORE.settings = {feeRate:0.10};
  STORE.users.forEach(u=>{ if(!u.role) u.role='user'; if(!u.status) u.status='ativo'; if(!u.email) u.email=u.id+'@exemplo.com'; });
  // Ensure admin user exists in demo data
  if(!STORE.users.find(u=>u.role==='admin')){
    const extras = buildExtraUsers();
    extras.forEach(u=>{ if(!STORE.users.find(x=>x.id===u.id)) STORE.users.push(u); });
  }
}
async function initStoreAsync(){
  // Detectar callback OAuth: hash começa com access_token (Supabase redireciona com tokens no hash)
  const isOAuthCallback = location.hash.startsWith('#access_token=') || location.hash.startsWith('#error=');

  // Fast path: render imediato (mostra loading se for callback OAuth)
  initStore();
  if(isOAuthCallback){
    document.getElementById('app').innerHTML = `<div class="oauth-loading"><svg style="width:36px;height:36px;animation:spin 1s linear infinite" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/></svg><p>Finalizando login…</p></div>`;
  } else {
    render();
  }

  try {
    // onAuthStateChange: reagir a login/logout em qualquer momento
    sb.auth.onAuthStateChange(async (event, session) => {
      if(event === 'SIGNED_OUT'){
        STORE.currentUserId = null; saveState(); render();
      } else if((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && session){
        // Garantir perfil existe (novo usuário Google)
        await ensureGoogleProfile(session.user);
        await loadSupabaseUser(session.user);
        await Promise.all([loadUserOrders(), loadUserOffers(), loadUserFavorites(), loadSupabaseQuestions()]);
        // Se veio de OAuth callback, limpar hash e redirecionar
        if(isOAuthCallback || location.hash.startsWith('#access_token=') || pendingGoogleNext){
          const nextParam = pendingGoogleNext || new URLSearchParams(location.search).get('next');
          pendingGoogleNext = null;
          const user = currentUser();
          const dest = nextParam || (user && !user.city ? '/perfil' : '/');
          history.replaceState(null, '', window.location.pathname);
          location.hash = '#'+dest;
          if(!user?.city) toast('Bem-vindo(a)! Complete seu perfil com cidade e estado.');
          else toast('Bem-vindo(a) de volta, '+(user?.name||'').split(' ')[0]+'!');
        }
        render();
      }
    });

    const {data: {session}} = await sb.auth.getSession();
    if(session){
      await ensureGoogleProfile(session.user);
      await loadSupabaseUser(session.user);
    }
    await loadSupabaseProducts();
    await loadSupabaseQuestions();
    if(STORE.currentUserId && isRealUser(STORE.currentUserId)){
      await Promise.all([loadUserOrders(), loadUserOffers(), loadUserFavorites()]);
    }
    if(!isOAuthCallback) render();
  } catch(e){ console.warn('Supabase unavailable, usando dados locais', e); if(!isOAuthCallback) render(); }
}
function resetDemoData(){
  try{ localStorage.removeItem(STORE_KEY); }catch(e){}
  location.hash = '#/';
  STORE = freshState();
  saveState();
  render();
  toast('Dados de demonstração reiniciados.');
}

function currentUser(){ return STORE.currentUserId ? sellerById(STORE.currentUserId) : null; }
function isLoggedIn(){ return !!STORE.currentUserId; }
function isFavorited(pid){ return STORE.favorites.includes(pid); }
function toggleFavorite(pid){
  if(!isLoggedIn()){ toast('Entre na sua conta para favoritar produtos.'); go('#/login?next='+encodeURIComponent(location.hash.slice(1)||'/')); return; }
  const i = STORE.favorites.indexOf(pid);
  if(i>=0){
    STORE.favorites.splice(i,1);
    if(isRealUser(STORE.currentUserId)){
      sb.from('favorites').delete().eq('user_id', STORE.currentUserId).eq('product_id', pid).then(()=>{});
    }
  } else {
    STORE.favorites.unshift(pid);
    if(isRealUser(STORE.currentUserId)){
      sb.from('favorites').insert({user_id: STORE.currentUserId, product_id: pid}).then(()=>{});
    }
  }
  saveState();
}
function questionsFor(pid){ return STORE.questions[pid] || []; }
function pendingQuestionsForSeller(sellerId){
  let n=0;
  Object.keys(STORE.questions).forEach(pid=>{
    const p = productById(pid);
    if(p && p.sellerId===sellerId){ STORE.questions[pid].forEach(q=>{ if(!q.answer) n++; }); }
  });
  return n;
}
function pendingOffersForSeller(sellerId){
  return STORE.offers.filter(o=>{ const p=productById(o.productId); return p && p.sellerId===sellerId && o.status==='pendente'; }).length;
}
function sellerListings(sellerId){ return STORE.products.filter(p=>p.sellerId===sellerId); }
function ordersAsBuyer(userId){ return STORE.orders.filter(o=>o.buyerId===userId).sort((a,b)=> b.date.localeCompare(a.date)); }
function ordersAsSeller(userId){ return STORE.orders.filter(o=>o.sellerId===userId).sort((a,b)=> b.date.localeCompare(a.date)); }

/* ============================================================
   UTILS
   ============================================================ */
function money(v){ return 'R$ ' + Number(v).toLocaleString('pt-BR',{minimumFractionDigits:2, maximumFractionDigits:2}); }
function escapeHtml(s){ return String(s==null?'':s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function fmtDate(iso){
  const d = new Date(iso);
  if(isNaN(d)) return iso;
  return d.toLocaleDateString('pt-BR', {day:'2-digit', month:'short', year:'numeric'});
}
function fmtDateLong(iso){
  const d = new Date(iso);
  if(isNaN(d)) return iso;
  return d.toLocaleDateString('pt-BR', {month:'long', year:'numeric'});
}
// Nome do produto sem repetir o tipo ("Putter teste" + "Putter" virava "Putter teste Putter").
function productName(p){
  const model = String(p.model||'');
  if(p.category!=='taco' || !p.type || model.toLowerCase().includes(String(p.type).toLowerCase())) return model;
  return model+' '+p.type;
}
function plural(n, um, varios){ return n+' '+(n===1?um:varios); }
function timeAgo(iso){
  const d = new Date(iso), now = new Date();
  const days = Math.floor((now-d)/86400000);
  if(days<=0) return 'hoje';
  if(days===1) return 'ontem';
  if(days<7) return days+' dias atrás';
  if(days<30) return plural(Math.floor(days/7),'semana','semanas')+' atrás';
  return plural(Math.floor(days/30),'mês','meses')+' atrás';
}
function initialsOf(name){ return name.split(' ').filter(Boolean).slice(0,2).map(w=>w[0]).join('').toUpperCase(); }
function starString(rating){ const full=Math.round(rating); return '★★★★★'.slice(0,full)+'☆☆☆☆☆'.slice(0,5-full); }
function qs(sel,root){ return (root||document).querySelector(sel); }
function qsa(sel,root){ return Array.from((root||document).querySelectorAll(sel)); }
function debounce(fn,ms){ let t; return (...a)=>{ clearTimeout(t); t=setTimeout(()=>fn(...a),ms); }; }
function go(hash){ location.hash = hash; }

/* toast */
let __toastTimer=null;
function toast(msg){
  const root = document.getElementById('toast-root');
  root.innerHTML = `<div class="toast" role="status">${ICONS.flag}<span>${escapeHtml(msg)}</span></div>`;
  clearTimeout(__toastTimer);
  __toastTimer = setTimeout(()=>{ root.innerHTML=''; }, 3200);
}

/* modal */
function openModal(innerHtml){
  const root = document.getElementById('modal-root');
  root.innerHTML = `<div class="modal-overlay" data-close-modal>
    <div class="modal-box card" role="dialog" aria-modal="true">
      <button class="icon-btn modal-close" data-close-modal aria-label="Fechar">${ICONS.close}</button>
      ${innerHtml}
    </div>
  </div>`;
}
function closeModal(){ document.getElementById('modal-root').innerHTML=''; }
function confirmDialog(title, text, okLabel, action, dataAttrs){
  openModal(`<h3 style="font-size:20px;margin-bottom:8px;padding-right:30px">${title}</h3>
    <p style="font-size:14px;color:var(--color-ink-muted);margin-bottom:20px">${text}</p>
    <div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap">
      <button class="btn btn-ghost btn-sm" data-action="close-modal">Cancelar</button>
      <button class="btn btn-primary btn-sm" data-action="${action}" ${dataAttrs||''}>${okLabel}</button>
    </div>`);
}

/* ============================================================
   ICONS — small stroke-based line-icon set (24x24, currentColor)
   ============================================================ */
const ICONS = {
  search:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.2" y2="16.2"/></svg>',
  heart:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 20.5s-7.5-4.6-10-9.3C0.3 7.8 2 4 5.8 4c2.1 0 3.6 1.1 4.5 2.6C11.2 5.1 12.7 4 14.8 4 18.6 4 20.3 7.8 18.7 11.2 16.2 15.9 12 20.5 12 20.5z"/></svg>',
  user:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="3.6"/><path d="M4.5 20c1.4-3.8 4.3-5.8 7.5-5.8s6.1 2 7.5 5.8"/></svg>',
  menu:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/></svg>',
  close:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="5" y1="5" x2="19" y2="19"/><line x1="19" y1="5" x2="5" y2="19"/></svg>',
  chevronDown:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>',
  chevronLeft:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>',
  chevronRight:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>',
  mapPin:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s7-6.3 7-12a7 7 0 1 0-14 0c0 5.7 7 12 7 12z"/><circle cx="12" cy="9" r="2.4"/></svg>',
  flag:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="21" x2="5" y2="3"/><path d="M5 4h13l-3.2 4.5L18 13H5"/></svg>',
  check:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 12 9.5 18 20 6"/></svg>',
  checkCircle:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="7.5 12.5 10.5 15.5 16.5 9"/></svg>',
  camera:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l1.6-2.4h6.8L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.6"/></svg>',
  upload:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V4M12 4 7.5 8.5M12 4l4.5 4.5"/><path d="M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15"/></svg>',
  trash:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 7 20 7"/><path d="M9 7V4.6c0-.6.5-1.1 1.1-1.1h3.8c.6 0 1.1.5 1.1 1.1V7"/><path d="M6.5 7 7.3 19a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4L17.5 7"/></svg>',
  edit:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20l.9-3.9L15.6 5.4a1.6 1.6 0 0 1 2.3 0l1.7 1.7a1.6 1.6 0 0 1 0 2.3L8.9 20.1z"/><line x1="14.3" y1="6.7" x2="18.3" y2="10.7"/></svg>',
  pause:'<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4.5" height="14" rx="1"/><rect x="13.5" y="5" width="4.5" height="14" rx="1"/></svg>',
  play:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l13-7.5z"/></svg>',
  home:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11.5 12 4l8 7.5"/><path d="M6 10v9a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-9"/></svg>',
  grid:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/></svg>',
  tag:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12.6 3.5h5.9v5.9L8.6 19.3a1.4 1.4 0 0 1-2 0l-3.9-3.9a1.4 1.4 0 0 1 0-2z"/><circle cx="15.5" cy="7.5" r="1.3"/></svg>',
  message:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16v11H8.5L4 19.5z"/></svg>',
  truck:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="7" width="11" height="9"/><path d="M13.5 10h4l3 3v3h-7z"/><circle cx="7" cy="18" r="1.6"/><circle cx="17" cy="18" r="1.6"/></svg>',
  box:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8 12 3.5 20.5 8 12 12.5z"/><path d="M3.5 8v9L12 21.5 20.5 17V8"/><line x1="12" y1="12.5" x2="12" y2="21.5"/></svg>',
  card:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5.5" width="18" height="13" rx="1.6"/><line x1="3" y1="9.5" x2="21" y2="9.5"/><line x1="6.5" y1="14.5" x2="10.5" y2="14.5"/></svg>',
  pix:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 4.5 4.5 8.5a2.8 2.8 0 0 0 0 4l4 4a2.8 2.8 0 0 0 4 0l4-4a2.8 2.8 0 0 0 0-4l-4-4a2.8 2.8 0 0 0-4 0z"/><circle cx="12" cy="12" r="2"/></svg>',
  plus:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
  clock:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 16 14"/></svg>',
  shield:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5 19 6.5V11c0 5-3 8.3-7 9.5-4-1.2-7-4.5-7-9.5V6.5z"/><polyline points="8.5 12 11 14.5 15.5 9.5"/></svg>',
  arrowRight:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="12" x2="20" y2="12"/><polyline points="13 5 20 12 13 19"/></svg>',
  logout:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4H5.5A1.5 1.5 0 0 0 4 5.5v13A1.5 1.5 0 0 0 5.5 20H9"/><polyline points="15 8 19.5 12 15 16"/><line x1="19.5" y1="12" x2="9" y2="12"/></svg>',
  club:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="9" y1="3" x2="6" y2="17.5"/><path d="M6 17.5c-.3 1.5.9 2.8 2.3 2.4 1.7-.5 2.6-2 2.1-3.6-.4-1.4-2-2-3.3-1.3"/></svg>',
  ballIcon:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="8.5"/><circle cx="9" cy="9" r=".4" fill="currentColor" stroke="none"/><circle cx="13" cy="8" r=".4" fill="currentColor" stroke="none"/><circle cx="16" cy="11" r=".4" fill="currentColor" stroke="none"/><circle cx="8" cy="13" r=".4" fill="currentColor" stroke="none"/><circle cx="12" cy="15" r=".4" fill="currentColor" stroke="none"/><circle cx="16" cy="15" r=".4" fill="currentColor" stroke="none"/></svg>',
  shoeIcon:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 16.5c0-1.4 1-2.4 2.3-3l3.5-1.6c.8-.4 1.3-1.1 1.6-2l.6-2c.3-1 1.5-1.5 2.4-1l1 .5c-.4 1-.5 1.9-.2 2.9l.6 2 4.6 1.5c1.4.5 2.2 1.8 2.2 3.2v1a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/></svg>',
  filter:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="6" x2="20" y2="6"/><line x1="7" y1="12" x2="17" y2="12"/><line x1="10" y1="18" x2="14" y2="18"/></svg>',
  sort:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="6" y1="6" x2="6" y2="18"/><polyline points="3 9 6 6 9 9"/><line x1="18" y1="18" x2="18" y2="6"/><polyline points="21 15 18 18 15 15"/></svg>',
  photoOff:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l1.6-2.4h6.8L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3"/></svg>',
  inbox:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 13.5 6.5 5.5h11L20 13.5"/><path d="M4 13.5h4.8l1 2.5h4.4l1-2.5H20V18a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/></svg>',
  gift:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="9" width="16" height="11" rx="1"/><line x1="4" y1="13" x2="20" y2="13"/><line x1="12" y1="9" x2="12" y2="20"/><path d="M12 9C9 9 8 6.5 9.5 5S13 4.5 12 9z"/><path d="M12 9c3 0 4-2.5 2.5-4S11 4.5 12 9z"/></svg>',
  star:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 3.2 14.7 9l6.3.6-4.7 4.2 1.4 6.2L12 16.9l-5.7 3.1 1.4-6.2L3 9.6 9.3 9z"/></svg>',
};
function icon(name,cls){ return (ICONS[name]||'').replace('<svg ', `<svg class="icon ${cls||''}" `); }

/* ============================================================
   BRAND MARK
   ============================================================ */
const BRAND_HTML = `<span class="brand-word">gimme<i class="brand-ball"></i></span><small>golf<br>shop</small>`;

/* ============================================================
   ROUTER
   ============================================================ */
const PROTECTED_PREFIXES = ['favoritos','compras','checkout','vendedor','perfil','admin'];

function parseHash(){
  let h = location.hash.slice(1) || '/';
  const qi = h.indexOf('?');
  let query = '';
  if(qi>=0){ query = h.slice(qi+1); h = h.slice(0,qi); }
  if(!h.startsWith('/')) h = '/'+h;
  const params = new URLSearchParams(query);
  const segments = h.split('/').filter(Boolean);
  return {path:h, segments, params};
}

function currentPathFull(){ return location.hash.slice(1) || '/'; }

function render(){
  const {path, segments, params} = parseHash();
  checkAllAutoReleases();
  stopTrackingPoll();

  if(segments.length && PROTECTED_PREFIXES.includes(segments[0]) && !isLoggedIn()){
    const isOwnProfileOrPublic = false;
    location.hash = '#/login?next='+encodeURIComponent(path);
    return;
  }

  const app = document.getElementById('app');
  let html = '';
  try{
    html = dispatch(segments, params);
  }catch(e){
    console.error(e);
    html = viewError();
  }
  app.innerHTML = html;
  window.scrollTo({top:0, behavior:'instant' in window ? 'instant':'auto'});
  renderTopbar();
  renderMobileNav();
  maybeStartTrackingPoll(segments);
  mountGoogleButtons();
  if(typeof BallCursor!=='undefined') requestAnimationFrame(BallCursor.refresh);
}
// render() sempre volta ao topo; depois de enviar algo no meio da página
// (pergunta, resposta) devolve a pessoa ao trecho em que estava.
function keepInView(selector){
  const el = document.querySelector(selector);
  if(el) el.scrollIntoView({block:'start', behavior:'instant' in window ? 'instant':'auto'});
}

function dispatch(seg, params){
  if(seg.length===0) return viewHome();
  switch(seg[0]){
    case 'busca': return viewSearch(params);
    case 'produto': return seg[1] ? viewProduct(seg[1]) : viewNotFound();
    case 'loja': return seg[1] ? viewSellerPublic(seg[1]) : viewNotFound();
    case 'login': return isLoggedIn() ? viewAlreadyLoggedIn(params.get('next')) : viewLogin(params);
    case 'cadastro': return isLoggedIn() ? viewAlreadyLoggedIn() : viewSignup();
    case 'perfil': return viewMyProfile();
    case 'favoritos': return viewFavorites();
    case 'como-funciona': return viewHowItWorks();
    case 'compras': return seg[1] ? viewOrderDetail(seg[1],'buyer',params) : viewMyPurchases();
    case 'checkout': return seg[1] ? viewCheckout(seg[1], params) : viewNotFound();
    case 'vendedor': return dispatchVendedor(seg, params);
    case 'fitting': return viewFitting(params);
    case 'admin': return dispatchAdmin(seg, params);
    case 'dev': return dispatchDev(seg, params);
    default: return viewNotFound();
  }
}
function dispatchVendedor(seg, params){
  if(seg.length===1) return viewSellerDashboard();
  switch(seg[1]){
    case 'anuncios': return viewSellerListings(params);
    case 'cadastrar': return seg[2] ? viewWizard(seg[2], seg[3], params) : viewSellerCreatePick();
    case 'vendas': return seg[2] ? viewOrderDetail(seg[2],'seller',params) : viewSellerSales();
    case 'perguntas': return viewSellerQuestions();
    case 'ofertas': return viewSellerOffers();
    case 'perfil': return viewSellerProfileEdit();
    default: return viewNotFound();
  }
}

/* ============================================================
   TOPBAR / MOBILE NAV / FOOTER
   ============================================================ */
function navLink(hash,label,activePrefix){
  const cur = currentPathFull();
  const active = activePrefix ? cur.startsWith(activePrefix) : cur===hash.slice(1);
  return `<a href="${hash}" class="${active?'active':''}">${label}</a>`;
}

function megaFeature(img, plate, label, href){
  return `<a class="mega-feature" href="${href}" style="--plate:var(--plate-${plate})"><img src="${IMG(img)}" alt=""><span class="cap"><span>${label}</span><i>${icon('arrowRight')}</i></span></a>`;
}
function renderTopbar(){
  const el = document.getElementById('topbar-row');
  const user = currentUser();
  const favCount = STORE.favorites.length;
  const badges = isLoggedIn() ? (pendingQuestionsForSeller(user.id)+pendingOffersForSeller(user.id)) : 0;
  const {path, params} = parseHash();
  const cat = path==='/busca' ? (params.get('cat')||'') : '';
  const on = cond => cond ? 'active' : '';
  const active = STORE.products.filter(p=>p.status==='ativo');
  const nType = t => active.filter(p=>p.category==='taco' && p.type===t).length;
  const q = (k,v) => '&'+k+'='+encodeURIComponent(v);
  const typeLink = (t,label,img,plate) => `<a class="big" href="#/busca?cat=taco${q('type',t)}" data-preview="${img}" data-plate="${plate}">${label}<span class="cnt">${nType(t)}</span></a>`;

  el.innerHTML = `
    <a href="#/" class="brand" aria-label="Gimme Golf Shop, página inicial">${BRAND_HTML}</a>
    <nav class="nav-main" aria-label="Principal">
      <div class="nav-item">
        <a href="#/busca?cat=taco" class="${on(cat==='taco')}">Tacos${icon('chevronDown')}</a>
        <div class="mega-panel"><div class="mega-inner">
          <div class="mega-col">
            <h6>Por tipo</h6>
            ${typeLink('Driver','Drivers','driver_a','butter')}
            ${typeLink('Madeira','Madeiras de fairway','wood_a','sky')}
            ${typeLink('Híbrido','Híbridos','hybrid_a','lilac')}
            ${typeLink('Ferro','Ferros','iron_b','mint')}
            ${typeLink('Wedge','Wedges','wedge_a','peach')}
            ${typeLink('Putter','Putters','putter_a','blush')}
            ${typeLink('Conjunto/Kit','Kits completos','kit_a','sand')}
          </div>
          <div class="mega-col">
            <h6>Por mão</h6>
            <a href="#/busca?cat=taco${q('hand','Destro')}">Destro</a>
            <a href="#/busca?cat=taco${q('hand','Canhoto')}">Canhoto</a>
            <h6 style="margin-top:22px">Por flex</h6>
            ${['Ladies','Senior','Regular','Stiff','X-Stiff'].map(f=>`<a href="#/busca?cat=taco${q('flex',f)}">${f}</a>`).join('')}
          </div>
          <div class="mega-col">
            <h6>Por marca</h6>
            ${['TaylorMade','Callaway','Titleist','Ping','Cobra','Mizuno','Srixon'].map(b=>`<a href="#/busca?cat=taco${q('brand',b)}">${b}</a>`).join('')}
          </div>
          ${megaFeature('driver_a','butter','Ver todos os tacos','#/busca?cat=taco')}
        </div></div>
      </div>
      <div class="nav-item">
        <a href="#/busca?cat=bola" class="${on(cat==='bola')}">Bolas${icon('chevronDown')}</a>
        <div class="mega-panel"><div class="mega-inner two">
          <div class="mega-col">
            <h6>Por estado</h6>
            <a class="big" href="#/busca?cat=bola${q('condition','Novas')}" data-preview="balls_white" data-plate="sky">Novas</a>
            <a class="big" href="#/busca?cat=bola${q('condition','Pouco usadas')}" data-preview="ball_tee" data-plate="blush">Pouco usadas</a>
            <a class="big" href="#/busca?cat=bola${q('condition','Usadas')}" data-preview="balls_pile" data-plate="mint">Usadas, para treino</a>
            <a class="big" href="#/busca?cat=bola${q('color','Amarela')}" data-preview="balls_yellow" data-plate="lilac">Amarelas</a>
          </div>
          <div class="mega-col">
            <h6>Por marca</h6>
            ${['Titleist','Callaway','TaylorMade','Srixon'].map(b=>`<a href="#/busca?cat=bola${q('brand',b)}">${b}</a>`).join('')}
            <h6 style="margin-top:22px">Por quantidade</h6>
            <a href="#/busca?cat=bola${q('qty','12')}">Dúzia</a>
            <a href="#/busca?cat=bola${q('qty','24')}">Lote de 24</a>
            <a href="#/busca?cat=bola${q('qty','50')}">Lote de 50</a>
          </div>
          ${megaFeature('balls_white','sky','Ver todas as bolas','#/busca?cat=bola')}
        </div></div>
      </div>
      <div class="nav-item"><a href="#/busca?cat=sapato" class="${on(cat==='sapato')}">Sapatos</a></div>
      <div class="nav-item">
        <a href="#/fitting" class="${on(path.startsWith('/fitting'))}">Fitting${icon('chevronDown')}</a>
        <div class="mega-panel"><div class="mega-inner">
          <div class="mega-col">
            <h6>Fitting online</h6>
            <a class="big" href="#/fitting">Qual taco é o seu?</a>
            <p style="margin-top:8px">Responda 6 perguntas sobre o seu jogo. O resultado é um perfil de taco e os anúncios ordenados pela nota de aderência.</p>
            <a href="#/fitting" class="btn btn-primary btn-sm" style="display:inline-flex;color:var(--color-primary-ink)">${STORE.fittingProfile?'Refazer o fitting':'Começar agora'}${icon('arrowRight')}</a>
          </div>
          <div class="mega-steps">
            <div class="mega-step"><span class="mono">01</span><b>Seu jogo</b><span>Handicap, distância com o ferro 7 e altura da bola.</span></div>
            <div class="mega-step"><span class="mono">02</span><b>Seu perfil</b><span>Flex, categoria da cabeça e comprimento recomendados.</span></div>
            <div class="mega-step"><span class="mono">03</span><b>Seus tacos</b><span>Anúncios em três faixas: ideal, próximo e alternativas.</span></div>
          </div>
          ${megaFeature('kit_a','lilac', STORE.fittingProfile?'Ver minhas recomendações':'Fazer meu fitting', STORE.fittingProfile?'#/fitting?step=resultado':'#/fitting')}
        </div></div>
      </div>
      <div class="nav-item">
        <a href="#/vendedor/cadastrar" class="${on(path.startsWith('/vendedor'))}">Vender${icon('chevronDown')}</a>
        <div class="mega-panel"><div class="mega-inner two">
          <div class="mega-col">
            <h6>Anunciar</h6>
            <a class="big" href="#/vendedor/cadastrar/taco" data-preview="driver_b" data-plate="butter">Um taco ou jogo de ferros</a>
            <a class="big" href="#/vendedor/cadastrar/bola" data-preview="balls_pile" data-plate="mint">Bolas</a>
            <a class="big" href="#/vendedor/cadastrar/sapato" data-preview="shoes_white" data-plate="sky">Sapatos</a>
          </div>
          <div class="mega-col">
            <h6>Portal do vendedor</h6>
            <a href="#/vendedor">Visão geral</a>
            <a href="#/vendedor/anuncios">Meus anúncios</a>
            <a href="#/vendedor/vendas">Vendas e envios</a>
            <a href="#/vendedor/perguntas">Perguntas</a>
            <a href="#/vendedor/ofertas">Ofertas recebidas</a>
          </div>
          ${megaFeature('driver_b','butter','Anunciar meu taco','#/vendedor/cadastrar/taco')}
        </div></div>
      </div>
      <div class="nav-item"><a href="#/como-funciona" class="${on(path==='/como-funciona')}">Como funciona</a></div>
    </nav>
    <form class="searchbar-desktop" data-form="topsearch" role="search">
      ${icon('search')}
      <input type="text" name="q" placeholder="Buscar" autocomplete="off" aria-label="Buscar" enterkeyhint="search">
    </form>
    <div class="nav-actions">
      <button class="icon-btn" data-nav="#/busca" aria-label="Buscar" title="Buscar">${icon('search')}</button>
      <button class="icon-btn" data-nav="#/favoritos" aria-label="Favoritos" title="Favoritos">${icon('heart')}${favCount?`<span class="badge-dot"></span>`:''}</button>
      ${user ? `
        <div class="avatar-chip" data-menu-toggle="account" role="button" tabindex="0" aria-label="Minha conta">
          <span class="avatar-circle" style="background:${user.color}">${user.initials}</span>
          ${badges>0?`<span class="mono" style="color:var(--color-danger);font-size:11.5px;font-weight:500">${badges}</span>`:''}
        </div>
      ` : `<button class="icon-btn" data-nav="#/login" aria-label="Entrar" title="Entrar">${icon('user')}</button>`}
      <button class="btn-sell" data-nav="#/vendedor/cadastrar">${icon('plus')}<span>Vender meu taco</span></button>
    </div>
  `;
  if(user){
    qs('[data-menu-toggle="account"]', el).addEventListener('click', (e)=>{
      e.stopPropagation();
      openAccountMenu(user);
    });
  }
}

function openAccountMenu(user){
  openModal(`
    <div style="display:flex;align-items:center;gap:12px;margin-bottom:18px">
      <span class="avatar-circle lg" style="background:${user.color}">${user.initials}</span>
      <div>
        <div style="font-weight:700;font-size:16px">${escapeHtml(user.name)}</div>
        <div style="font-size:12.5px;color:var(--color-ink-muted)">${escapeHtml(user.city)}, ${user.state}</div>
      </div>
    </div>
    <ul style="display:flex;flex-direction:column;gap:2px">
      <li><a href="#/perfil" class="dash-link" data-close-modal>${icon('user')}Meu perfil</a></li>
      <li><a href="#/vendedor" class="dash-link" data-close-modal>${icon('grid')}Portal do vendedor</a></li>
      <li><a href="#/compras" class="dash-link" data-close-modal>${icon('box')}Minhas compras</a></li>
      <li><a href="#/favoritos" class="dash-link" data-close-modal>${icon('heart')}Favoritos</a></li>
      ${user.role==='admin' ? `<li><a href="#/admin" class="dash-link" data-close-modal>${icon('shield')}Painel admin</a></li><li><a href="#/dev" class="dash-link" data-close-modal>${icon('grid')}Dev panel</a></li>` : ''}
      <li><button class="dash-link" style="width:100%;text-align:left;border:none;background:none;cursor:pointer" data-action="logout">${icon('logout')}Sair</button></li>
    </ul>
  `);
}

function renderMobileNav(){
  const el = document.getElementById('mobilenav');
  const cur = currentPathFull();
  const is = p => cur===p || (p!=='/' && cur.startsWith(p));
  el.innerHTML = `
    <a href="#/" class="${cur==='/'?'active':''}">${icon('home')}Home</a>
    <a href="#/busca" class="${is('/busca')||is('/produto')?'active':''}">${icon('search')}Comprar</a>
    <a href="#/fitting" class="${is('/fitting')?'active':''}">${icon('flag')}Fitting</a>
    <a href="#/vendedor/cadastrar" class="${is('/vendedor')?'active':''}">${icon('plus')}Vender</a>
    <a href="#${isLoggedIn()?'/perfil':'/login'}" class="${is('/perfil')||is('/login')||is('/favoritos')||is('/compras')?'active':''}">${icon('user')}Perfil</a>
  `;
}

function footerHtml(){
  return `
  <footer class="footer">
    <div class="wrap">
      <div class="footer-grid">
        <div>
          <a href="#/" class="brand" style="margin-bottom:14px">${BRAND_HTML}</a>
          <p style="font-size:14px;line-height:1.6;max-width:34ch">Marketplace de equipamento de golfe usado: tacos, bolas e sapatos com ficha técnica completa e fitting online.</p>
        </div>
        <div><h5>Comprar</h5>
          <a href="#/busca?cat=taco">Tacos</a><a href="#/busca?cat=bola">Bolas</a><a href="#/busca?cat=sapato">Sapatos</a><a href="#/fitting">Fitting online</a>
        </div>
        <div><h5>Vender</h5>
          <a href="#/vendedor/cadastrar">Anunciar equipamento</a><a href="#/vendedor">Portal do vendedor</a><a href="#/como-funciona">Como funciona</a>
        </div>
        <div><h5>Conta</h5>
          <a href="#/login">Entrar</a><a href="#/cadastro">Criar conta</a><a href="#/favoritos">Favoritos</a><a href="#/compras">Minhas compras</a>
        </div>
        <div><h5>Legal</h5>
          <a href="/privacidade.html">Política de privacidade</a><a href="/termos.html">Termos de uso</a><a href="mailto:contato@gimmegolf.com.br">Contato</a>
        </div>
      </div>
      <div class="footer-bottom">
        <span>© 2026 Gimme Golf Shop. Protótipo de produto, com dados fictícios.</span>
        <button data-action="reset-demo">Reiniciar dados de demonstração</button>
      </div>
      <div class="footer-word" aria-hidden="true">gimme<span class="cup" data-cup></span></div>
    </div>
  </footer>`;
}

/* ============================================================
   REUSABLE COMPONENTS
   ============================================================ */
function pill(status){ return `<span class="pill ${LISTING_STATUS_PILL[status]||'pill-neutral'}">${LISTING_STATUS_LABEL[status]||status}</span>`; }

function conditionLine(p){
  if(p.category==='taco') return `Estado da cabeça: <b>${p.headCondition}</b>`;
  if(p.category==='bola') return `Estado: <b>${p.ballCondition}</b>`;
  return `Estado: <b>${p.shoeCondition}</b>`;
}
function metaLine(p){
  if(p.category==='taco'){
    const bits=[p.hand];
    if(p.flex) bits.push(p.flex);
    if(p.loft) bits.push(p.loft);
    return bits.filter(Boolean).join(' · ');
  }
  if(p.category==='bola') return `${p.quantity} unidades · ${p.color}`;
  return `Tam. ${p.size} · ${p.color}`;
}

function productCard(p){
  const fav = isFavorited(p.id);
  const showStatus = p.status!=='ativo';
  const alt = p.photos[1] ? p.photos[1].replace('class="plate', 'class="plate alt') : '';
  const name = productName(p);
  return `<article class="pcard" data-nav="#/produto/${p.id}" data-cursor="Ver" tabindex="0" role="link" aria-label="${escapeHtml(p.brand+' '+name)}">
    <div class="pcard-media">
      ${showStatus?`<div class="pcard-status">${pill(p.status)}</div>`:''}
      <button class="pcard-fav ${fav?'active':''}" data-action="toggle-fav" data-id="${p.id}" aria-label="Favoritar">${icon('heart')}</button>
      ${p.photos[0]}${alt}
      <span class="pcard-cta">Ver detalhes<i>${icon('arrowRight')}</i></span>
    </div>
    <div class="pcard-body">
      <div class="pcard-brand">${p.brand}${isRealUser(p.sellerId)?'':' <span class="demo-tag" title="Anúncio fictício de demonstração">Exemplo</span>'}</div>
      <div class="pcard-model">${name}</div>
      <div class="pcard-meta">${metaLine(p)}</div>
      <div class="pcard-condition">${conditionLine(p)}</div>
      <div class="pcard-bottom">
        <div>
          <div class="pcard-price">${money(p.price)}</div>
          ${p.location?`<div class="pcard-loc">${icon('mapPin')}${p.location}</div>`:''}
        </div>
      </div>
    </div>
  </article>`;
}

function productGrid(list){
  if(!list.length) return emptyState('inbox','Nenhum produto encontrado','Tente ajustar os filtros ou buscar por outro termo.');
  return `<div class="grid-products">${list.map(productCard).join('')}</div>`;
}

// Busca ou filtro sem resultado: oferece limpar e ver a categoria inteira.
function noResultsState(){
  const {params} = parseHash();
  const cat = params.get('cat');
  const catHref = cat ? '#/busca?cat='+encodeURIComponent(cat) : '#/busca';
  const hasNarrowing = [...params.keys()].some(k=>k!=='cat');
  const ctas = `<div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:14px" data-no-results>
    ${hasNarrowing?`<a href="${catHref}" class="btn btn-primary btn-sm">Limpar busca e filtros</a>`:''}
    <a href="#/busca" class="btn btn-outline btn-sm">Ver todos os produtos</a>
    <a href="#/fitting" class="btn btn-ghost btn-sm">Descobrir o taco ideal</a>
  </div>`;
  return emptyState('inbox','Nenhum produto encontrado', params.get('q') ? 'Nada com “'+escapeHtml(neutralizeText(params.get('q')))+'” por enquanto. Tente outro termo ou tire algum filtro.' : 'Tente tirar algum filtro ou buscar por outro termo.', ctas);
}
function emptyState(iconName, title, desc, ctaHtml){
  return `<div class="empty-state">${icon(iconName)}<h3>${title}</h3><p>${desc}</p>${ctaHtml||''}</div>`;
}

function starsBlock(rating){
  return `<span class="stars">${starString(rating)}</span> <span class="mono">${rating.toFixed(1)}</span>`;
}

function breadcrumb(items){
  return `<div class="breadcrumb">${items.map((it,i)=> i<items.length-1 ? `<a href="${it.href}">${it.label}</a><span>/</span>` : `<span>${it.label}</span>`).join('')}</div>`;
}

function sellerMiniCard(sellerId, opts){
  opts = opts||{};
  const s = sellerById(sellerId);
  if(!s) return '';
  return `<a href="#/loja/${s.id}" class="seller-card" style="text-decoration:none;cursor:pointer">
    <span class="avatar-circle" style="background:${s.color}">${s.initials}</span>
    <div class="info">
      <div class="name">${escapeHtml(s.name)}${s.verified?' <span title="Vendedor verificado" style="color:var(--color-success)">'+icon('shield')+'</span>':''}</div>
      <div class="meta">${starsBlock(s.rating)} · ${s.salesCount} vendas${s.city?' · '+escapeHtml(sellerLocation(s.id)):''}</div>
    </div>
    ${icon('chevronRight')}
  </a>`;
}

function viewNotFound(){
  return section(`<div class="wrap section">${emptyState('search','Página não encontrada','O endereço acessado não existe neste protótipo.', `<a href="#/" class="btn btn-primary">Voltar para a home</a>`)}</div>`);
}
function viewError(){
  return `<div class="wrap section">${emptyState('inbox','Algo deu errado ao carregar esta tela','Tente voltar para a home e navegar novamente.', `<a href="#/" class="btn btn-primary">Voltar para a home</a>`)}</div>${footerHtml()}`;
}
function section(inner){ return inner + footerHtml(); }

/* ============================================================
   VIEW: HOME
   ============================================================ */
function viewHome(){
  const active = STORE.products.filter(p=>p.status==='ativo');
  const nType = t => active.filter(p=>p.category==='taco' && p.type===t).length;
  const nCat = c => active.filter(p=>p.category===c).length;
  const anun = n => n===1 ? '1 anúncio' : n+' anúncios';
  const featured = ['t001','t006','t010','b003','t007','t004','t008','t013']
    .map(productById).filter(p=>p && p.status==='ativo');
  const types = [
    ['Driver','Drivers','driver_a','butter'], ['Madeira','Madeiras','wood_a','sky'], ['Híbrido','Híbridos','hybrid_a','lilac'],
    ['Ferro','Ferros','iron_a','mint'], ['Wedge','Wedges','wedge_a','peach'], ['Putter','Putters','putter_a','blush'],
    ['Conjunto/Kit','Kits','kit_a','sand'],
  ];
  const tile = (href,label,img,plate,n) => `<a class="type-tile" href="${href}">
      <span class="disc" style="--plate:var(--plate-${plate})"><img src="${IMG(img)}" alt="" loading="lazy"></span>
      <b>${label}</b><span>${anun(n)}</span>
    </a>`;

  return section(`
    <section class="hero wrap">
      <div class="hero-card" data-tilt>
        <img class="hero-bg" src="${IMG('hero')}" alt="Bola de golfe parada na beira do buraco, ao lado da bandeira">
        <div class="hero-inner">
          <span class="hero-eyebrow">${icon('flag')} Marketplace de golfe usado</span>
          <h1>O taco certo é <em>gimme.</em></h1>
          <p class="lead">Compre e venda tacos usados com ficha técnica de verdade: loft, flex, mão e o estado da cabeça, da vara e do grip. E descubra em 2 minutos qual combina com o seu jogo.</p>
          <div class="hero-ctas">
            <a href="#/busca?cat=taco" class="btn btn-accent">Comprar tacos${icon('arrowRight')}</a>
            <a href="#/fitting" class="btn btn-light">Fazer meu fitting</a>
          </div>
          <form class="hero-search" data-form="topsearch" role="search">
            <input type="text" name="q" placeholder="Busque por marca, modelo ou equipamento..." autocomplete="off" aria-label="Buscar equipamento">
            <button class="btn btn-accent" type="submit" aria-label="Buscar">${icon('search')}</button>
          </form>
          <div class="hero-examples">
            <span>Experimente:</span>
            <a href="#/busca?q=TaylorMade%20Stealth">TaylorMade Stealth</a>
            <a href="#/busca?q=Callaway">Callaway</a>
            <a href="#/busca?q=Titleist%20Pro%20V1">Titleist Pro V1</a>
          </div>
        </div>
        <div class="hero-gloss"><b>gimme</b> <i>(s.)</i><br>O putt tão curto que ninguém pede para bater. Bola dada.</div>
        <a class="hero-badge" href="#/fitting" aria-label="Fitting online grátis, em 2 minutos" data-cursor="Fitting">
          <svg viewBox="0 0 120 120" aria-hidden="true"><defs><path id="hero-badge-path" d="M60,60 m-45,0 a45,45 0 1,1 90,0 a45,45 0 1,1 -90,0"/></defs>
            <circle cx="60" cy="60" r="60" fill="#DDF247"/>
            <text font-family="DM Mono, ui-monospace, monospace" font-size="9.5" font-weight="500" fill="#0D1F17"><textPath href="#hero-badge-path" textLength="280" lengthAdjust="spacing">FITTING ONLINE GRÁTIS · EM 2 MINUTOS · </textPath></text>
          </svg>
          <span class="core">${icon('flag')}</span>
        </a>
      </div>

      <div class="flows">
        <a class="flow-card" href="#/busca?cat=taco" style="--plate:var(--plate-butter)" data-tilt data-cursor="Comprar">
          <img src="${IMG('driver_a')}" alt=""><span class="tag">Comprar</span><span class="go">${icon('arrowRight')}</span>
          <h3>Tacos com ficha técnica completa</h3>
          <p>${anun(nCat('taco'))} de tacos, com perguntas ao vendedor e pagamento protegido até a entrega.</p>
        </a>
        <a class="flow-card" href="#/fitting" style="--plate:var(--plate-mint)" data-tilt data-cursor="Testar">
          <img src="${IMG('iron_b')}" alt=""><span class="tag">Fitting online</span><span class="go">${icon('arrowRight')}</span>
          <h3>Descubra o taco que combina com você</h3>
          <p>Seis perguntas sobre o seu jogo e os anúncios aparecem ordenados pela nota de aderência.</p>
        </a>
        <a class="flow-card" href="#/vendedor/cadastrar" style="--plate:var(--plate-blush)" data-tilt data-cursor="Vender">
          <img src="${IMG('putter_a')}" alt=""><span class="tag">Vender</span><span class="go">${icon('arrowRight')}</span>
          <h3>Seu taco parado vale dinheiro</h3>
          <p>Anúncio guiado, com as fotos e as especificações que o comprador de golfe procura.</p>
        </a>
      </div>
    </section>

    <section class="section wrap" style="padding-bottom:20px">
      <div class="section-head"><h2>Compre por categoria</h2><a class="link-more" href="#/busca">Ver tudo ${icon('arrowRight')}</a></div>
      <div class="type-row">
        ${types.map(([t,label,img,plate])=> tile('#/busca?cat=taco&type='+encodeURIComponent(t), label, img, plate, nType(t))).join('')}
        ${tile('#/busca?cat=bola','Bolas','balls_white','sky',nCat('bola'))}
        ${tile('#/busca?cat=sapato','Sapatos','shoes_white','mint',nCat('sapato'))}
      </div>
    </section>

    <section class="section wrap">
      <div class="section-head">
        <h2>Em destaque</h2>
        <a class="link-more" href="#/busca">Ver todos ${icon('arrowRight')}</a>
      </div>
      ${productGrid(featured)}
    </section>

    <section class="wrap section-tight">
      ${fittingBannerHtml()}
    </section>

    <section class="wrap section-tight">
      <div class="sell-band" data-tilt>
        <div class="sb-media">
          <img src="${IMG('driver_b')}" alt="" loading="lazy">
          <div class="sb-tagprice"><span class="mono" style="font-size:10px;letter-spacing:.1em;text-transform:uppercase;color:#55645A">Exemplo de anúncio</span><b>R$ 1.850,00</b>Driver · Destro · Stiff · 10.5°</div>
        </div>
        <div class="sb-text">
          <span class="eyebrow">Vender</span>
          <h2>Seu taco parado vale dinheiro.</h2>
          <p>Quem compra taco usado quer saber loft, flex e o estado de cada parte. O anúncio guiado pede exatamente isso, e o seu equipamento aparece para quem procura por ele.</p>
          <ul class="sell-steps">
            <li><span class="mono">01</span><span><b>Fotos e ficha técnica.</b> Um passo a passo para taco, bola ou sapato.</span></li>
            <li><span class="mono">02</span><span><b>Preço fixo ou ofertas.</b> Você decide se aceita propostas.</span></li>
            <li><span class="mono">03</span><span><b>Venda acompanhada.</b> Perguntas, envio e rastreio no portal do vendedor.</span></li>
          </ul>
          <div><a href="#/vendedor/cadastrar" class="btn btn-accent">Anunciar meu taco${icon('arrowRight')}</a></div>
        </div>
      </div>
    </section>

    <section class="wrap section" style="padding-bottom:0">
      <div class="trust-row">
        <div class="trust-cell">${icon('tag')}<b>Ficha técnica completa</b><span>Loft, flex, mão, comprimento e o estado da cabeça, da vara e do grip em todo anúncio.</span></div>
        <div class="trust-cell">${icon('shield')}<b>Pagamento protegido</b><span>O valor fica retido e só é liberado ao vendedor depois da entrega confirmada.</span></div>
        <div class="trust-cell">${icon('truck')}<b>Envio com rastreio</b><span>Acompanhe o pedido do despacho até a porta, com o código dos Correios.</span></div>
        <div class="trust-cell">${icon('message')}<b>Perguntas públicas</b><span>Tire dúvidas com o vendedor antes de comprar. As respostas ficam no anúncio.</span></div>
      </div>
    </section>
  `);
}

/* ============================================================
   VIEW: PRODUCT DETAIL
   ============================================================ */
function specRows(p){
  const rows = [];
  if(p.category==='taco'){
    rows.push(['Marca',p.brand],['Modelo',p.model],['Tipo',p.type]);
    if(p.setInfo) rows.push(['Composição do jogo', p.setInfo]);
    if(p.headCategory) rows.push(['Categoria da cabeça', p.headCategory]);
    if(p.loft) rows.push(['Loft', p.loft]);
    rows.push(['Mão', p.hand]);
    if(p.flex) rows.push(['Flex', p.flex]);
    rows.push(['Comprimento', p.length], ['Material da vara', p.shaftMaterial]);
    rows.push(['Estado da cabeça', p.headCondition], ['Estado da vara', p.shaftCondition], ['Estado do grip', p.gripCondition]);
    rows.push(['Headcover', p.headcover?'Sim, incluso':'Não incluso']);
    if(p.year) rows.push(['Ano', String(p.year)]);
    if(p.customizations) rows.push(['Customizações', p.customizations]);
  } else if(p.category==='bola'){
    rows.push(['Marca',p.brand],['Modelo',p.model],['Quantidade', p.quantity+' unidades'],['Estado de conservação', p.ballCondition],['Cor', p.color]);
  } else {
    rows.push(['Marca',p.brand],['Modelo',p.model],['Número/tamanho', String(p.size)],['Cor', p.color],['Estado de conservação', p.shoeCondition]);
  }
  return rows;
}
function scorecardBlock(p){
  return `<div class="scorecard">
    <div class="scorecard-title">Especificações</div>
    ${specRows(p).map(([l,v])=>`<div class="spec-row"><span class="spec-label">${l}</span><span class="spec-value">${escapeHtml(v)}</span></div>`).join('')}
  </div>`;
}

function viewProduct(id){
  const p = productById(id);
  if(!p) return viewNotFound();
  const seller = sellerOrPlaceholder(p.sellerId);
  const isOwner = isLoggedIn() && STORE.currentUserId===p.sellerId;
  const sold = p.status==='vendido';
  const qas = questionsFor(p.id);
  const answeredCount = qas.filter(q=>q.answer).length;
  const catLabel = p.category==='taco'?'Tacos':p.category==='bola'?'Bolas':'Sapatos';
  const myOffer = myPendingOffer(p.id);

  return section(`
    <div class="wrap page-head" style="padding-bottom:0">
      ${breadcrumb([{href:'#/',label:'Home'},{href:'#/busca?cat='+p.category,label:catLabel},{label:p.brand+' '+p.model}])}
    </div>
    <div class="wrap section-tight">
      <div class="pdp-layout">
        <div class="pdp-gallery">
          <div class="gallery" data-product-id="${p.id}">
            <div class="gallery-thumbs">
              ${p.photos.map((ph,i)=>`<div class="gallery-thumb ${i===0?'active':''}" data-action="gallery-select" data-index="${i}">${ph}</div>`).join('')}
            </div>
            <div class="gallery-mainwrap">
              <div class="gallery-main" id="gallery-main">${p.photos[0]}</div>
              <div class="gallery-cap" id="gallery-cap">${photoCaption(p,0)}</div>
            </div>
          </div>
        </div>
        <div class="pdp-details">
          <div>${scorecardBlock(p)}</div>
          ${p.description?`<div style="margin-top:24px">
            <h3 style="font-size:15px;margin-bottom:8px">Descrição do vendedor</h3>
            <p style="font-size:13.5px;color:var(--color-ink-muted);line-height:1.7">${escapeHtml(p.description)}</p>
          </div>`:''}

          <div style="margin-top:36px" id="qa-section">
            <h3 style="font-size:17px;margin-bottom:4px">Perguntas sobre este produto</h3>
            <p style="font-size:12.5px;color:var(--color-ink-muted);margin-bottom:16px">${qas.length? `${plural(qas.length,'pergunta','perguntas')} · ${plural(answeredCount,'respondida','respondidas')} publicamente` : 'Nenhuma pergunta ainda, seja o primeiro a perguntar.'}</p>
            ${qas.length? `<div>${qas.map(q=>qaItem(q,p,isOwner)).join('')}</div>` : ''}
            ${isOwner ? (qas.some(q=>!q.answer) ? `<div class="card card-pad" style="margin-top:14px;background:var(--color-surface-alt);border:none">
                <p style="font-size:13px;color:var(--color-ink-muted)">Este é o seu anúncio. Responda as perguntas pendentes acima para ajudar outros compradores.</p>
              </div>` : '') : (isLoggedIn() ? `
              <form data-form="ask-question" data-product-id="${p.id}" style="margin-top:16px">
                <div class="field">
                  <label>Tem alguma dúvida sobre este produto?</label>
                  <textarea class="input" name="question" placeholder="Faça uma pergunta ao vendedor..." required></textarea>
                </div>
                <button class="btn btn-outline" type="submit">${icon('message')}Enviar pergunta</button>
              </form>` : `
              <div class="card card-pad" style="margin-top:14px;text-align:center">
                <p style="font-size:13.5px;margin-bottom:10px">Entre na sua conta para perguntar ao vendedor.</p>
                <a href="#/login?next=${encodeURIComponent('/produto/'+p.id)}" class="btn btn-primary btn-sm">Entrar</a>
              </div>`)}
          </div>
        </div>

        <div class="pdp-info">
          <div class="pdp-title-row">
            <div>
              <div class="pcard-brand">${p.brand}</div>
              <h1 style="font-size:24px">${productName(p)}</h1>
            </div>
            <button class="icon-btn" style="border:1px solid var(--color-border)" data-action="toggle-fav" data-id="${p.id}" aria-label="Favoritar">${icon(isFavorited(p.id)?'heart':'heart')}</button>
          </div>
          <div class="pdp-price mono">${money(p.price)}</div>
          ${p.offersAccepted && !sold ? `<div class="pdp-offer-note">Vendedor aceita ofertas</div>`:''}
          ${isRealUser(p.sellerId)?'':`<p class="demo-note" data-demo-note>Anúncio de exemplo, com vendedor fictício. Serve para mostrar como o site funciona.</p>`}
          <div class="pdp-quicktags">
            ${pill(p.status)}
            ${p.location?`<span class="pill pill-neutral">${icon('mapPin')}${p.location}</span>`:''}
          </div>

          ${isOwner ? `
            <div class="card card-pad" style="margin-top:22px;background:var(--color-primary-soft);border:none">
              <p style="font-size:13.5px;font-weight:600;margin-bottom:10px">Este é o seu anúncio.</p>
              <div style="display:flex;gap:8px;flex-wrap:wrap">
                <a href="#/vendedor/anuncios" class="btn btn-primary btn-sm">Gerenciar em Meus anúncios</a>
              </div>
            </div>
          ` : sold ? `
            <div class="card card-pad" style="margin-top:22px;background:var(--color-surface-alt);border:none">
              <p style="font-size:13.5px;font-weight:600">Este produto já foi vendido.</p>
              <p style="font-size:12.5px;color:var(--color-ink-muted);margin-top:4px">Que tal ver outros anúncios parecidos?</p>
              <a href="#/busca?cat=${p.category}" class="btn btn-outline btn-sm" style="margin-top:10px">Ver mais ${catLabel.toLowerCase()}</a>
            </div>
          ` : `
            <div class="pdp-actions">
              <button class="btn btn-primary" data-action="buy-now" data-id="${p.id}">${icon('tag')}Comprar</button>
              ${p.offersAccepted && !myOffer?`<button class="btn btn-outline" data-action="make-offer" data-id="${p.id}">Fazer uma oferta</button>`:''}
              <button class="btn btn-ghost" data-action="toggle-fav" data-id="${p.id}">${icon('heart')}${isFavorited(p.id)?'Favoritado':'Favoritar'}</button>
            </div>
            ${myOffer?`<p class="pdp-offer-note" data-my-offer style="margin-top:10px">Você ofertou <b class="mono">${money(myOffer.amount)}</b> em ${fmtDate(myOffer.date)}. Aguardando a resposta do vendedor.</p>`:''}
          `}

          ${sellerMiniCard(p.sellerId)}

          <div class="trust-list">
            <div class="trust-item">${icon('checkCircle')}Ficha técnica completa e estruturada</div>
            <div class="trust-item">${icon('checkCircle')}${p.photos.length>1 ? p.photos.length+' imagens em diferentes ângulos' : 'Imagem do equipamento no anúncio'}</div>
            <div class="trust-item">${icon('checkCircle')}${answeredCount>0? (answeredCount===1?'1 pergunta pública respondida':answeredCount+' perguntas públicas respondidas'):'Perguntas públicas abertas a qualquer comprador'}</div>
            <div class="trust-item">${icon('checkCircle')}Vendedor no Gimme Golf Shop desde ${fmtDateLong(seller.joined)}</div>
            <div class="trust-item" style="color:var(--color-ink-faint)">${icon('clock')}Verificação de produto e de vendedor: em breve</div>
          </div>
        </div>
      </div>
    </div>
  `);
}

function qaItem(q,p,isOwner){
  const seller = sellerOrPlaceholder(p.sellerId);
  return `<div class="qa-item">
    <div class="qa-q">
      ${icon('user')}
      <div style="flex:1">
        <div class="qa-bubble"><span class="qa-name">${escapeHtml(q.buyer)}</span><br>${escapeHtml(q.text)}</div>
        <div class="qa-meta">${fmtDate(q.date)}</div>
      </div>
    </div>
    ${q.answer ? `<div class="qa-a">
      <span class="avatar-circle" style="background:${seller.color};width:28px;height:28px;font-size:11px">${seller.initials}</span>
      <div style="flex:1">
        <div class="qa-bubble seller"><span class="qa-name">${escapeHtml(seller.name)} (vendedor)</span><br>${escapeHtml(q.answer)}</div>
      </div>
    </div>` : isOwner ? `<form class="qa-a" data-form="answer-question" data-product-id="${p.id}" data-question-id="${q.id}" style="width:100%">
      <span class="avatar-circle" style="background:${seller.color};width:28px;height:28px;font-size:11px">${seller.initials}</span>
      <div style="flex:1;display:flex;gap:8px">
        <input class="input" name="answer" placeholder="Responder a esta pergunta..." required style="flex:1">
        <button class="btn btn-primary btn-sm" type="submit">Responder</button>
      </div>
    </form>` : `<div class="qa-a"><span style="width:28px"></span><span style="font-size:12px;color:var(--color-ink-faint)">Aguardando resposta do vendedor</span></div>`}
  </div>`;
}

/* ============================================================
   VIEW: LOGIN / CADASTRO
   ============================================================ */
const BR_STATES = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'];

function viewAlreadyLoggedIn(next){
  const user = currentUser();
  const dest = (typeof next==='string' && next.startsWith('/') && !next.startsWith('//')) ? next : '/';
  return section(`
    <div class="auth-shell">
      <div class="card" data-already-logged>
        <h1 style="font-size:22px;margin-bottom:6px">Você já está na sua conta</h1>
        <p style="font-size:13px;color:var(--color-ink-muted);margin-bottom:18px">Entrou como ${escapeHtml(user ? user.name : '')}.</p>
        <a href="#${escapeHtml(dest)}" class="btn btn-primary btn-block">Continuar</a>
        <button class="btn btn-ghost btn-block" style="margin-top:8px" data-action="switch-account" data-next="${escapeHtml(dest)}">Entrar com outra conta</button>
        <p class="auth-switch"><a href="#/perfil">Ir para o meu perfil</a></p>
      </div>
    </div>
  `);
}
function viewLogin(params){
  const next = params.get('next')||'/';
  return section(`
    <div class="auth-shell">
      <div class="card">
        <div class="eyebrow" style="margin-bottom:8px">Entrar</div>
        <h1 style="font-size:22px;margin-bottom:6px">Bem-vindo de volta</h1>
        <p style="font-size:13px;color:var(--color-ink-muted);margin-bottom:22px">Entre para comprar, favoritar e anunciar equipamentos.</p>
        <div class="gsi-wrap" data-gsi="${escapeHtml(next)}"><div data-gsi-slot hidden></div><button class="btn-google" data-action="login-google" data-next="${escapeHtml(next)}">${googleIcon()}Continuar com o Google</button></div>
        <div class="divider-or" style="margin:16px 0">ou entre com e-mail</div>
        <form data-form="login" data-next="${escapeHtml(next)}">
          <div class="field"><label>E-mail</label><input class="input" type="email" name="email" placeholder="voce@email.com" autocomplete="email" required></div>
          <div class="field"><label>Senha</label><input class="input" type="password" name="password" placeholder="••••••••" autocomplete="current-password" required></div>
          <div style="display:flex;justify-content:flex-end;margin-bottom:16px"><a href="#" data-action="forgot-password" style="font-size:12.5px;color:var(--color-accent-strong);font-weight:700">Esqueci minha senha</a></div>
          <button class="btn btn-primary btn-block" type="submit">Entrar</button>
        </form>
        <div class="divider-or">contas de demonstração</div>
        <div class="chip-row" style="justify-content:center">
          ${SELLERS.map(s=>`<button class="chip" data-action="quick-login" data-id="${s.id}" data-next="${escapeHtml(next)}">${s.name.split(' ')[0]}</button>`).join('')}
          <button class="chip" data-action="quick-login" data-id="admin" data-next="/admin">${icon('shield')} Administrador</button>
        </div>
        <p class="auth-switch">Não tem conta? <a href="#/cadastro">Criar conta</a></p>
      </div>
    </div>
  `);
}

function viewSignup(){
  return section(`
    <div class="auth-shell">
      <div class="card">
        <div class="eyebrow" style="margin-bottom:8px">Criar conta</div>
        <h1 style="font-size:22px;margin-bottom:6px">Comece a comprar e vender</h1>
        <p style="font-size:13px;color:var(--color-ink-muted);margin-bottom:22px">Seu perfil serve tanto para comprar quanto para vender equipamentos.</p>
        <div class="gsi-wrap" data-gsi="/perfil"><div data-gsi-slot hidden></div><button class="btn-google" data-action="login-google" data-next="/perfil">${googleIcon()}Continuar com o Google</button></div>
        <div class="divider-or" style="margin:16px 0">ou cadastre com e-mail</div>
        <form data-form="signup">
          <div class="field"><label>Nome</label><input class="input" type="text" name="fullName" placeholder="Seu nome completo" required></div>
          <div class="field"><label>E-mail</label><input class="input" type="email" name="email" placeholder="voce@email.com" required></div>
          <div class="field"><label>Senha</label><input class="input" type="password" name="password" placeholder="Mínimo 8 caracteres, com letras e números" minlength="8" pattern="(?=.*[A-Za-z])(?=.*[0-9]).{8,}" title="Use pelo menos 8 caracteres, com letras e números" autocomplete="new-password" required></div>
          <div class="field-row">
            <div class="field"><label>Cidade</label><input class="input" type="text" name="city" placeholder="Sua cidade" required></div>
            <div class="field"><label>Estado</label><select class="input" name="state" required><option value="">UF</option>${BR_STATES.map(s=>`<option value="${s}">${s}</option>`).join('')}</select></div>
          </div>
          <button class="btn btn-primary btn-block" type="submit" style="margin-top:6px">Criar conta</button>
          <p class="hint" style="margin-top:10px;text-align:center" data-terms-note>Ao criar a conta, você concorda com os <a href="termos.html" target="_blank" rel="noopener">Termos de uso</a> e a <a href="privacidade.html" target="_blank" rel="noopener">Política de privacidade</a>.</p>
        </form>
        <p class="auth-switch">Já tem conta? <a href="#/login">Entrar</a></p>
      </div>
    </div>
  `);
}

/* ============================================================
   VIEW: PERFIL / FAVORITOS / SELLER PUBLIC / COMO FUNCIONA
   ============================================================ */
function profileStatBlock(user){
  return `<div class="stat-row">
    <div class="stat-tile"><div class="n mono">${starString(user.rating)}</div><div class="l">${user.rating.toFixed(1)} de reputação · ${user.ratingCount} avaliações</div></div>
    <div class="stat-tile"><div class="n mono">${user.salesCount}</div><div class="l">Vendas realizadas</div></div>
    <div class="stat-tile"><div class="n mono">${ordersAsBuyer(user.id).length}</div><div class="l">Compras realizadas</div></div>
    <div class="stat-tile"><div class="n mono">${sellerListings(user.id).filter(p=>p.status==='ativo').length}</div><div class="l">Anúncios ativos</div></div>
  </div>`;
}

function viewMyProfile(){
  const user = currentUser();
  return section(`
    <div class="wrap page-head"><h1>Meu perfil</h1></div>
    <div class="wrap section-tight">
      <div class="card card-pad" style="display:flex;gap:18px;align-items:center;flex-wrap:wrap;margin-bottom:24px">
        <span class="avatar-circle xl" style="background:${user.color}">${user.initials}</span>
        <div style="flex:1;min-width:200px">
          <div style="font-family:var(--font-display);font-size:22px;font-weight:600">${escapeHtml(user.name)} ${user.verified?icon('shield'):''}</div>
          <div style="font-size:13px;color:var(--color-ink-muted);margin-top:2px">${icon('mapPin')} ${escapeHtml(user.city)}, ${user.state} · Membro desde ${fmtDateLong(user.joined)}</div>
        </div>
        <a href="#/loja/${user.id}" class="btn btn-outline btn-sm">Ver como vendedor público</a>
      </div>
      ${profileStatBlock(user)}
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:14px;margin-bottom:32px">
        <a href="#/vendedor" class="row-card" style="margin:0"><div class="info"><div class="title">${icon('grid')} Portal do vendedor</div><div class="sub">Gerenciar anúncios e vendas</div></div>${icon('chevronRight')}</a>
        <a href="#/compras" class="row-card" style="margin:0"><div class="info"><div class="title">${icon('box')} Minhas compras</div><div class="sub">Pedidos em andamento e concluídos</div></div>${icon('chevronRight')}</a>
        <a href="#/favoritos" class="row-card" style="margin:0"><div class="info"><div class="title">${icon('heart')} Favoritos</div><div class="sub">${plural(STORE.favorites.length,'produto salvo','produtos salvos')}</div></div>${icon('chevronRight')}</a>
      </div>
      <div class="card card-pad" style="max-width:520px">
        <h3 style="font-size:15px;margin-bottom:14px">Editar dados</h3>
        <form data-form="edit-profile">
          <div class="field"><label>Nome</label><input class="input" type="text" name="fullName" value="${escapeHtml(user.name)}" required></div>
          <div class="field-row">
            <div class="field"><label>Cidade</label><input class="input" type="text" name="city" value="${escapeHtml(user.city)}" required></div>
            <div class="field"><label>Estado</label><select class="input" name="state"><option value="">UF</option>${BR_STATES.map(s=>`<option value="${s}" ${s===user.state?'selected':''}>${s}</option>`).join('')}</select></div>
          </div>
          <div class="field"><label>Sobre você (mostrado no seu perfil público)</label><textarea class="input" name="bio">${escapeHtml(user.bio||'')}</textarea></div>
          <button class="btn btn-primary" type="submit">Salvar alterações</button>
        </form>
      </div>
    </div>
  `);
}

function viewFavorites(){
  const items = STORE.favorites.map(productById).filter(Boolean);
  return section(`
    <div class="wrap page-head"><h1>Meus favoritos</h1></div>
    <div class="wrap section-tight">
      ${items.length ? items.map(p=>`
        <div class="row-card">
          <a href="#/produto/${p.id}" class="thumb">${p.photos[0]}</a>
          <div class="info">
            <a href="#/produto/${p.id}"><div class="title">${p.brand} ${p.model}</div></a>
            <div class="sub">${conditionLine(p)} · ${escapeHtml(sellerOrPlaceholder(p.sellerId).name)}${p.location?' · '+p.location:''}</div>
            <div style="margin-top:4px">${pill(p.status)}</div>
          </div>
          <div class="price mono">${money(p.price)}</div>
          <div class="actions">
            <button class="btn btn-outline btn-sm" data-action="toggle-fav" data-id="${p.id}">Remover</button>
          </div>
        </div>
      `).join('') : emptyState('heart','Você ainda não possui favoritos.','Toque no coração de um anúncio para salvá-lo aqui e comparar depois.', `<a href="#/busca" class="btn btn-primary">Explorar produtos</a>`)}
    </div>
  `);
}

function viewSellerPublic(sellerId){
  const s = sellerById(sellerId);
  if(!s) return viewNotFound();
  const listings = sellerListings(sellerId).filter(p=>p.status==='ativo');
  return section(`
    <div class="wrap page-head"><h1>Loja de ${escapeHtml(s.name.split(' ')[0])}</h1></div>
    <div class="wrap section-tight">
      <div class="card card-pad" style="display:flex;gap:18px;align-items:center;flex-wrap:wrap;margin-bottom:20px">
        <span class="avatar-circle xl" style="background:${s.color}">${s.initials}</span>
        <div style="flex:1;min-width:220px">
          <div style="font-family:var(--font-display);font-size:22px;font-weight:600">${escapeHtml(s.name)} ${s.verified?icon('shield'):''}</div>
          <div style="font-size:13px;color:var(--color-ink-muted);margin-top:2px">${s.city?icon('mapPin')+' '+escapeHtml(sellerLocation(s.id))+' · ':''}Membro desde ${fmtDateLong(s.joined)}</div>
          <div style="margin-top:8px">${starsBlock(s.rating)} <span style="color:var(--color-ink-muted);font-size:12.5px">· ${s.salesCount} vendas realizadas</span></div>
        </div>
      </div>
      ${s.bio?`<p style="font-size:13.5px;color:var(--color-ink-muted);max-width:70ch;line-height:1.7;margin-bottom:26px">${escapeHtml(s.bio)}</p>`:''}
      <div class="section-head"><h2>Anúncios ativos (${listings.length})</h2></div>
      ${productGrid(listings)}
    </div>
  `);
}

function viewHowItWorks(){
  const buyerSteps = [
    ['Encontre','Busque por marca, modelo, tipo de taco, flex, mão ou tamanho. Os filtros são feitos para equipamento de golfe, não para classificados genéricos.'],
    ['Confira a ficha técnica','Cada anúncio traz especificações completas e fotos em vários ângulos, além do estado de conservação de cada parte do equipamento.'],
    ['Tire dúvidas','Pergunte ao vendedor publicamente. As respostas ficam visíveis para todos os próximos compradores.'],
    ['Compre com segurança','Finalize a compra pelo checkout simulado e acompanhe o status do pedido até a entrega.'],
  ];
  const sellerSteps = [
    ['Cadastre seu equipamento','Um passo a passo guiado pede as fotos e informações certas, diferentes para taco, bola e sapato.'],
    ['Defina o preço','Escolha um preço fixo ou aceite ofertas dos compradores interessados.'],
    ['Responda perguntas','Compradores podem perguntar antes de comprar. Respostas rápidas aumentam a confiança no seu anúncio.'],
    ['Acompanhe a venda','Gerencie tudo pelo portal do vendedor: anúncios ativos, pendentes, vendidos e pausados.'],
  ];
  return section(`
    <div class="wrap page-head"><h1>Como funciona</h1><p style="color:var(--color-ink-muted);margin-top:6px;max-width:60ch">O Gimme Golf Shop foi pensado para quem joga golfe de verdade, com informações específicas de equipamento em cada etapa da compra e da venda.</p></div>
    <div class="wrap section-tight hiw-grid" style="display:grid;grid-template-columns:1fr 1fr;gap:40px">
      <div>
        <div class="eyebrow" style="margin-bottom:10px">Para compradores</div>
        ${buyerSteps.map((s,i)=>`<div class="hiw-step"><div class="hiw-num mono">0${i+1}</div><div><h3>${s[0]}</h3><p>${s[1]}</p></div></div>`).join('')}
      </div>
      <div>
        <div class="eyebrow" style="margin-bottom:10px">Para vendedores</div>
        ${sellerSteps.map((s,i)=>`<div class="hiw-step"><div class="hiw-num mono">0${i+1}</div><div><h3>${s[0]}</h3><p>${s[1]}</p></div></div>`).join('')}
      </div>
    </div>
    <div class="wrap section-tight" style="margin-top:10px">
      <a href="#/vendedor/cadastrar" class="btn btn-accent">${icon('plus')}Anunciar meu equipamento</a>
      <a href="#/busca" class="btn btn-outline" style="margin-left:10px">Começar a buscar</a>
    </div>
  `);
}

/* ============================================================
   VIEW: SEARCH / MARKETPLACE LISTING
   ============================================================ */
const LOCATIONS = ['Porto Alegre, RS','São Paulo, SP','Rio de Janeiro, RJ','Curitiba, PR','Belo Horizonte, MG','Florianópolis, SC'];
const SORT_OPTIONS = [
  ['relevancia','Relevância'], ['menor-preco','Menor preço'], ['maior-preco','Maior preço'],
  ['recentes','Mais recentes'], ['melhor-estado','Melhor estado'],
];
function conditionRank(p){
  if(p.category==='bola') return BALL_CONDITIONS.indexOf(p.condition);
  return CONDITION_LEVELS.indexOf(p.condition);
}
function matchesQuery(p,q){
  const hay = [p.brand,p.model,p.category,p.type,p.description].filter(Boolean).join(' ').toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every(term=>hay.includes(term));
}
function multiVals(params,key){ const v=params.get(key); return v? v.split(',').filter(Boolean) : []; }
function toggleParamHref(params,key,value){
  const p = new URLSearchParams(params.toString());
  const vals = multiVals(p,key);
  const i = vals.indexOf(value);
  if(i>=0) vals.splice(i,1); else vals.push(value);
  if(vals.length) p.set(key, vals.join(',')); else p.delete(key);
  return '#/busca?'+p.toString();
}
function setParamHref(params,key,value){
  const p = new URLSearchParams(params.toString());
  if(value===null||value==='') p.delete(key); else p.set(key,value);
  return '#/busca?'+p.toString();
}
function removeParamValueHref(params,key,value){
  const p = new URLSearchParams(params.toString());
  if(value===undefined){ p.delete(key); return '#/busca?'+p.toString(); }
  const vals = multiVals(p,key).filter(v=>v!==value);
  if(vals.length) p.set(key, vals.join(',')); else p.delete(key);
  return '#/busca?'+p.toString();
}

function filterAndSort(params){
  const cat = params.get('cat')||'';
  const q = (params.get('q')||'').trim();
  let list = STORE.products.filter(p=>p.status==='ativo');
  if(cat) list = list.filter(p=>p.category===cat);
  if(q) list = list.filter(p=>matchesQuery(p,q));

  const brand = multiVals(params,'brand'); if(brand.length) list = list.filter(p=>brand.includes(p.brand));
  const cond = multiVals(params,'condition'); if(cond.length) list = list.filter(p=>cond.includes(p.condition));
  const loc = multiVals(params,'loc'); if(loc.length) list = list.filter(p=>loc.includes(p.location));
  const seller = params.get('seller'); if(seller) list = list.filter(p=>p.sellerId===seller);
  const priceMin = params.get('priceMin'); if(priceMin) list = list.filter(p=>p.price>=Number(priceMin));
  const priceMax = params.get('priceMax'); if(priceMax) list = list.filter(p=>p.price<=Number(priceMax));

  if(cat==='taco'){
    const type = multiVals(params,'type'); if(type.length) list = list.filter(p=>type.includes(p.type));
    const hand = multiVals(params,'hand'); if(hand.length) list = list.filter(p=>hand.includes(p.hand));
    const flex = multiVals(params,'flex'); if(flex.length) list = list.filter(p=>flex.includes(p.flex));
    const length = multiVals(params,'length'); if(length.length) list = list.filter(p=>length.includes(p.length));
    const headCond = multiVals(params,'headCond'); if(headCond.length) list = list.filter(p=>headCond.includes(p.headCondition));
    const shaftCond = multiVals(params,'shaftCond'); if(shaftCond.length) list = list.filter(p=>shaftCond.includes(p.shaftCondition));
    const gripCond = multiVals(params,'gripCond'); if(gripCond.length) list = list.filter(p=>gripCond.includes(p.gripCondition));
  } else if(cat==='bola'){
    const qty = multiVals(params,'qty'); if(qty.length) list = list.filter(p=>qty.includes(String(p.quantity)));
  } else if(cat==='sapato'){
    const size = multiVals(params,'size'); if(size.length) list = list.filter(p=>size.includes(String(p.size)));
    const color = multiVals(params,'color'); if(color.length) list = list.filter(p=>color.includes(p.color));
  }

  const sort = params.get('sort')||'relevancia';
  list = list.slice();
  if(sort==='menor-preco') list.sort((a,b)=>a.price-b.price);
  else if(sort==='maior-preco') list.sort((a,b)=>b.price-a.price);
  else if(sort==='recentes') list.sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||'')));
  else if(sort==='melhor-estado') list.sort((a,b)=>conditionRank(a)-conditionRank(b));
  else if(sort==='fitting' && STORE.fittingProfile){
    const scores = {};
    scoreAllTacosForProfile(STORE.fittingProfile).forEach(r=>{ scores[r.product.id] = r.score; });
    list.sort((a,b)=> (scores[b.id]!==undefined?scores[b.id]:-1) - (scores[a.id]!==undefined?scores[a.id]:-1));
  }
  else list.sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||'')));

  return list;
}

function facetOptions(baseList, key, getter){
  const counts = {};
  baseList.forEach(p=>{ const v=getter(p); if(v==null||v==='') return; counts[v]=(counts[v]||0)+1; });
  return Object.keys(counts).sort().map(v=>({value:v,count:counts[v]}));
}

// Painel de filtros no celular: continua aberto quando a pessoa escolhe um
// filtro (a tela re-renderiza a cada escolha).
let FILTERS_OPEN = false;
function filterGroup(title, options, params, key, labelFn){
  if(!options.length) return '';
  const selected = multiVals(params,key);
  return `<div class="filter-group">
    <h4>${title}</h4>
    ${options.map(o=>`<a href="${toggleParamHref(params,key,o.value)}" class="filter-opt" style="text-decoration:none;color:inherit">
      <input type="checkbox" ${selected.includes(o.value)?'checked':''} tabindex="-1" aria-hidden="true" style="pointer-events:none">
      <span>${labelFn?labelFn(o.value):o.value}</span><span class="cnt">${o.count}</span>
    </a>`).join('')}
  </div>`;
}

function viewSearch(params){
  const cat = params.get('cat')||'';
  const q = params.get('q')||'';
  const catScoped = STORE.products.filter(p=>p.status==='ativo' && (!cat || p.category===cat) && (!q || matchesQuery(p,q)));
  const list = filterAndSort(params);

  const noun = cat==='taco' ? (list.length===1?'taco encontrado':'tacos encontrados')
    : cat==='bola' ? (list.length===1?'anúncio de bola encontrado':'anúncios de bolas encontrados')
    : cat==='sapato' ? (list.length===1?'par encontrado':'pares encontrados')
    : (list.length===1?'produto encontrado':'produtos encontrados');

  const catTitle = cat==='taco'?'Tacos':cat==='bola'?'Bolas':cat==='sapato'?'Sapatos':'Todos os produtos';
  const sort = params.get('sort')||'relevancia';
  const sortOptions = (STORE.fittingProfile && cat==='taco') ? [...SORT_OPTIONS, ['fitting','Combina comigo']] : SORT_OPTIONS;
  let fittingScores = null;
  if(sort==='fitting' && STORE.fittingProfile){
    fittingScores = {};
    scoreAllTacosForProfile(STORE.fittingProfile).forEach(r=>{ fittingScores[r.product.id] = r.score; });
  }

  let categoryFilters = '';
  if(cat==='taco'){
    categoryFilters = `
      ${filterGroup('Tipo de taco', facetOptions(catScoped,'type',p=>p.type), params,'type')}
      <a href="#/fitting" class="link-skip" style="display:block;margin:-6px 0 14px">Não sei qual escolher</a>
      ${filterGroup('Destro / canhoto', facetOptions(catScoped,'hand',p=>p.hand), params,'hand')}
      ${filterGroup('Flex da vara', facetOptions(catScoped,'flex',p=>p.flex), params,'flex')}
      <a href="#/fitting" class="link-skip" style="display:block;margin:-6px 0 14px">Não sei qual escolher</a>
      ${filterGroup('Comprimento da vara', facetOptions(catScoped,'length',p=>p.length), params,'length')}
      ${filterGroup('Estado da cabeça', facetOptions(catScoped,'headCondition',p=>p.headCondition), params,'headCond')}
      ${filterGroup('Estado da vara', facetOptions(catScoped,'shaftCondition',p=>p.shaftCondition), params,'shaftCond')}
      ${filterGroup('Estado do grip', facetOptions(catScoped,'gripCondition',p=>p.gripCondition), params,'gripCond')}
    `;
  } else if(cat==='bola'){
    categoryFilters = `${filterGroup('Quantidade', facetOptions(catScoped,'quantity',p=>String(p.quantity)), params,'qty', v=>v+' unidades')}`;
  } else if(cat==='sapato'){
    categoryFilters = `
      ${filterGroup('Número', facetOptions(catScoped,'size',p=>String(p.size)), params,'size')}
      ${filterGroup('Cor', facetOptions(catScoped,'color',p=>p.color), params,'color')}
    `;
  }

  const activeTags = [];
  ['brand','condition','loc','type','hand','flex','length','headCond','shaftCond','gripCond','qty','size','color'].forEach(key=>{
    multiVals(params,key).forEach(v=> activeTags.push({key,value:v,label:v}));
  });
  if(params.get('seller')) activeTags.push({key:'seller', value:params.get('seller'), label:sellerById(params.get('seller'))?.name||'Vendedor', single:true});
  if(params.get('priceMin')) activeTags.push({key:'priceMin', value:params.get('priceMin'), label:'Min '+money(params.get('priceMin')), single:true});
  if(params.get('priceMax')) activeTags.push({key:'priceMax', value:params.get('priceMax'), label:'Máx '+money(params.get('priceMax')), single:true});

  const conditionOptionsForCat = cat==='bola' ? BALL_CONDITIONS : CONDITION_LEVELS;

  return section(`
    <div class="wrap page-head">
      ${breadcrumb([{href:'#/',label:'Home'},{href:'#/busca',label:'Comprar'},{label:catTitle}])}
      <h1>${catTitle}</h1>
    </div>
    <div class="wrap">
      <div class="mobile-filter-bar">
        <button class="btn btn-outline btn-sm" data-action="toggle-filters">${icon('filter')} Filtros</button>
        <select class="select-native" data-onchange="apply-sort" style="flex:1">
          ${sortOptions.map(([v,l])=>`<option value="${v}" ${sort===v?'selected':''}>${l}</option>`).join('')}
        </select>
      </div>
      <div class="search-layout">
        <aside class="filters-panel ${FILTERS_OPEN?'open':''}" id="filters-panel">
          <div class="filter-group">
            <h4>Categoria</h4>
            <div class="chip-row">
              <a href="${setParamHref(params,'cat',null)}" class="chip ${!cat?'active':''}">Todos</a>
              <a href="${setParamHref(params,'cat','taco')}" class="chip ${cat==='taco'?'active':''}">Tacos</a>
              <a href="${setParamHref(params,'cat','bola')}" class="chip ${cat==='bola'?'active':''}">Bolas</a>
              <a href="${setParamHref(params,'cat','sapato')}" class="chip ${cat==='sapato'?'active':''}">Sapatos</a>
            </div>
          </div>
          <div class="filter-group">
            <h4>Preço (R$)</h4>
            <form class="range-row" data-form="price-range">
              <input type="number" name="priceMin" placeholder="Mín" value="${params.get('priceMin')||''}">
              <span>–</span>
              <input type="number" name="priceMax" placeholder="Máx" value="${params.get('priceMax')||''}">
              <button class="btn btn-outline btn-sm" type="submit">Ir</button>
            </form>
          </div>
          ${filterGroup('Marca', facetOptions(catScoped,'brand',p=>p.brand), params,'brand')}
          ${categoryFilters}
          ${filterGroup('Estado de conservação', facetOptions(catScoped,'condition',p=>p.condition).sort((a,b)=>conditionOptionsForCat.indexOf(a.value)-conditionOptionsForCat.indexOf(b.value)), params,'condition')}
          ${filterGroup('Localização', facetOptions(catScoped.filter(p=>p.location),'location',p=>p.location), params,'loc')}
          <div class="filter-group">
            <h4>Vendedor</h4>
            <select class="select-native" style="width:100%" data-onchange="apply-seller">
              <option value="">Todos os vendedores</option>
              ${[...new Set(catScoped.map(p=>p.sellerId).filter(Boolean))].map(id=>sellerOrPlaceholder(id)).sort((a,b)=>String(a.name||'').localeCompare(String(b.name||''),'pt-BR')).map(s=>`<option value="${escapeHtml(s.id)}" ${params.get('seller')===s.id?'selected':''}>${escapeHtml(s.name)}</option>`).join('')}
            </select>
          </div>
        </aside>
        <div>
          <form class="search-toolbar" data-form="listsearch" style="width:100%">
            <input class="input" type="text" name="q" value="${escapeHtml(q)}" placeholder="Buscar por marca, modelo ou característica..." style="flex:1;min-width:220px">
            <div style="display:flex;align-items:center;gap:12px">
              <span class="result-count"><b class="mono">${list.length}</b> ${noun}</span>
              <select class="select-native" data-onchange="apply-sort">
                ${sortOptions.map(([v,l])=>`<option value="${v}" ${sort===v?'selected':''}>${l}</option>`).join('')}
              </select>
            </div>
          </form>
          ${activeTags.length ? `<div class="active-filters">
            ${activeTags.map(t=>`<span class="active-filter-tag">${escapeHtml(t.label)}<button data-nav="${t.single?setParamHref(params,t.key,null):removeParamValueHref(params,t.key,t.value)}">${icon('close')}</button></span>`).join('')}
            <a href="#/busca${cat?`?cat=${cat}`:''}" class="active-filter-tag" style="background:none;border:1px dashed var(--color-border-strong)">Limpar filtros</a>
          </div>`:''}
          ${searchResultsGrid(list, {scores: fittingScores, showPromo: cat==='taco' && !fittingScores})}
        </div>
      </div>
    </div>
  `);
}



/* ============================================================
   WIZARD STATE (persists across step navigation / re-renders)
   ============================================================ */
let WIZARD_KIND = null, WIZARD_EDIT_ID = null, WIZARD_STEP = 1, WIZARD_DATA = null;
let CHECKOUT_PRODUCT_ID = null, CHECKOUT_DATA = null;

function defaultDraftFor(kind){
  if(kind==='taco') return {category:'taco', brand:'', model:'', type:'', headCategory:'', year:'', loft:'', hand:'Destro', flex:'', length:'', shaftMaterial:'', setInfo:'', headCondition:'', shaftCondition:'', gripCondition:'', headcover:false, customizations:'', description:'', price:'', offersAccepted:true, photoUploads:{}};
  if(kind==='bola') return {category:'bola', brand:'', model:'', quantity:12, ballCondition:'', color:'', description:'', price:'', photoUploads:{}};
  return {category:'sapato', brand:'', model:'', size:'', color:'', shoeCondition:'', description:'', price:'', offersAccepted:true, photoUploads:{}};
}
function finalizePhotoSet(draft){
  const uploads = draft.photoUploads || {};
  const up = photoLabelsFor(draft).filter(l=>uploads[l]);
  if(up.length) return {labels: up, photos: up.map(l=>`<span class="plate"><img src="${uploads[l]}" alt="${escapeHtml(l)}"></span>`)};
  // Edição sem foto nova: mantém as fotos reais que o anúncio já tinha (antes
  // elas eram trocadas pelas ilustrações).
  const kept = (draft.photos||[]).filter(hasRealPhoto);
  if(kept.length) return {labels: (draft.photoLabels||[]).slice(0, kept.length), photos: kept};
  return {labels: generatedLabelsFor(draft), photos: photosForProduct(draft)};
}
function hasRealPhoto(html){ return /src="(?:data:image\/|https:\/\/twgwikobhfzgiavxqxnh\.supabase\.co\/storage\/)/.test(String(html||'')); }
function finalizePhotos(draft){ return finalizePhotoSet(draft).photos; }
function dataUrlToBlob(dataUrl){
  const comma = dataUrl.indexOf(',');
  const header = dataUrl.slice(0, comma);
  const mime = (header.match(/^data:([^;,]+)/)||[])[1] || 'image/jpeg';
  const bin = atob(dataUrl.slice(comma+1));
  const bytes = new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}
function readAndResizeImage(file, maxDim){
  return new Promise((resolve,reject)=>{
    const reader = new FileReader();
    reader.onload = ()=>{
      const img = new Image();
      img.onload = ()=>{
        let w=img.width, h=img.height;
        if(w>=h && w>maxDim){ h=Math.round(h*maxDim/w); w=maxDim; }
        else if(h>w && h>maxDim){ w=Math.round(w*maxDim/h); h=maxDim; }
        const canvas=document.createElement('canvas'); canvas.width=w||1; canvas.height=h||1;
        canvas.getContext('2d').drawImage(img,0,0,w,h);
        try{ resolve(canvas.toDataURL('image/jpeg',0.72)); }catch(e){ reject(e); }
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
function collectFormIntoDraft(form, draft){
  const fd = new FormData(form);
  for(const [k,v] of fd.entries()){ if(k==='dir') continue; draft[k]=v; }
  qsa('input[type=checkbox][name]', form).forEach(cb=>{ draft[cb.name] = cb.checked; });
}
async function finalizeWizardProduct(kind, editId, status){
  const draft = WIZARD_DATA;
  // Anúncio real precisa de foto real: a ilustração 3D enganaria o comprador.
  if(status==='ativo' && isRealUser(STORE.currentUserId) && !Object.values(draft.photoUploads||{}).some(Boolean) && !(draft.photos||[]).some(hasRealPhoto)){
    toast('Envie pelo menos uma foto real do produto para publicar. O anúncio pode ficar salvo como rascunho.');
    return null;
  }
  const base = { ...draft, id: editId || newProductId(kind==='taco'?'t':kind==='bola'?'b':'s', STORE.currentUserId), category:kind, status, sellerId: STORE.currentUserId, price: Number(draft.price)||0 };
  if(base.brand===OTHER_BRAND){
    const other = String(draft.brandOther||'').trim().slice(0,40);
    if(!other){ toast('Escreva qual é a marca do taco.'); return null; }
    base.brand = other;
  }
  delete base.brandOther;
  base._brandColor = BRAND_COLOR[base.brand]||'#1B3B2C';
  if(kind==='taco'){ base.condition = base.headCondition; base.offersAccepted = draft.offersAccepted!==false; base.headcover = !!draft.headcover; base.year = draft.year? Number(draft.year): null; }
  if(kind==='bola'){ base.condition = base.ballCondition; base.quantity = Number(draft.quantity)||1; base.offersAccepted=false; }
  if(kind==='sapato'){ base.condition = base.shoeCondition; base.size = draft.size? Number(draft.size): null; base.offersAccepted = draft.offersAccepted!==false; }
  base.location = sellerLocation(base.sellerId);
  const photoSet = finalizePhotoSet(base);
  base.photoLabels = photoSet.labels;
  base.photos = photoSet.photos;
  if(!base.createdAt) base.createdAt = new Date().toISOString();
  if(isRealUser(base.sellerId)){
    // Grava antes de dizer "publicado": anúncio novo é INSERT (nunca sobrescreve
    // outro), edição é UPDATE só do próprio anúncio.
    const row = { status: base.status, price: base.price, data: base };
    const {error} = editId
      ? await sb.from('products').update(row).eq('id', base.id).eq('seller_id', base.sellerId)
      : await sb.from('products').insert({ id: base.id, seller_id: base.sellerId, ...row });
    if(error){
      console.warn('Supabase product sync:', error);
      toast('Não conseguimos salvar o anúncio agora. Confira sua conexão e tente de novo.');
      return null;
    }
  }
  const idx = STORE.products.findIndex(p=>p.id===base.id);
  if(idx>=0) STORE.products[idx] = base; else STORE.products.push(base);
  saveState();
  WIZARD_KIND=null; WIZARD_DATA=null; WIZARD_EDIT_ID=null; WIZARD_STEP=1;
  return base;
}

function photoSlotGrid(draft, labels){
  return `<div class="photo-grid">${labels.map(l=>{
    const filled = draft.photoUploads && draft.photoUploads[l];
    return `<label class="photo-slot ${filled?'filled':''}">
      <input type="file" accept="image/*" capture="environment" style="display:none" data-action="photo-input" data-label="${escapeHtml(l)}">
      ${filled? `<img src="${filled}" style="width:100%;height:100%;object-fit:cover">${icon('check','check')}` : `${icon('camera')}<span>${escapeHtml(l)}</span>`}
    </label>`;
  }).join('')}</div>
  <p class="hint" style="margin-top:10px">${isRealUser(STORE.currentUserId) ? 'Toque em um quadro para tirar ou escolher uma foto. Para publicar, envie pelo menos uma foto real do produto.' : 'Toque em um quadro para simular o envio de uma foto pela câmera do celular. Quadros sem foto usam uma ilustração gerada automaticamente para este protótipo.'}</p>`;
}
function radioCards(name, options, current){
  return `<div class="radio-cards">${options.map(o=>`<label class="radio-card ${current===o?'active':''}"><input type="radio" name="${name}" value="${escapeHtml(o)}" ${current===o?'checked':''}><span>${escapeHtml(o)}</span></label>`).join('')}</div>`;
}
function conditionScale(name, current, scale){
  scale = scale || CONDITION_LEVELS;
  return `<div class="condition-scale">${scale.map(o=>`<label class="condition-opt ${current===o?'active':''}"><input type="radio" name="${name}" value="${escapeHtml(o)}" ${current===o?'checked':''}><span>${escapeHtml(o)}</span></label>`).join('')}</div>`;
}
function switchField(name, checked, label, hint){
  return `<div class="toggle-row"><div><div style="font-weight:600;font-size:13.5px">${label}</div>${hint?`<div class="hint">${hint}</div>`:''}</div><label class="switch ${checked?'on':''}"><input type="checkbox" name="${name}" ${checked?'checked':''}><span class="knob"></span></label></div>`;
}

/* ---------- taco wizard step contents ---------- */
const TACO_STEP_LABELS = ['Fotos','Identificação','Especificações','Estado','Complementos','Preço','Revisão'];
function stepPhotos(draft){
  return `<h3 style="font-size:16px;margin-bottom:6px">Fotos do taco</h3><p class="hint" style="margin-bottom:16px">Fotos de vários ângulos ajudam o comprador a confiar no anúncio.</p>${photoSlotGrid(draft, photoLabelsFor({category:'taco'}))}`;
}
function tacoBrandOptions(current){
  const list = [...TACO_BRANDS];
  // Anúncio antigo com marca fora da lista continua editável.
  if(current && !list.includes(current) && current!==OTHER_BRAND) list.push(current);
  list.push(OTHER_BRAND);
  return list.map(b=>`<option value="${escapeHtml(b)}" ${current===b?'selected':''}>${b===OTHER_BRAND?'Outra marca':escapeHtml(b)}</option>`).join('');
}
function stepIdentificacao(draft){
  return `<h3 style="font-size:16px;margin-bottom:16px">Identificação</h3>
    <div class="field-row">
      <div class="field"><label>Marca</label><select class="input" name="brand" required><option value="">Selecione</option>${tacoBrandOptions(draft.brand)}</select></div>
      <div class="field"><label>Modelo</label><input class="input" type="text" name="model" value="${escapeHtml(draft.model||'')}" placeholder="Ex: Stealth 2" required></div>
    </div>
    <div class="field"><label>Se escolheu “Outra”, qual é a marca?</label><input class="input" type="text" name="brandOther" maxlength="40" value="${escapeHtml(draft.brandOther||'')}" placeholder="Ex: Honma"></div>
    <div class="field"><label>Tipo de taco</label>${radioCards('type', CLUB_TYPES, draft.type)}</div>
    <div class="field" style="max-width:220px"><label>Ano (se conhecido)</label><input class="input" type="number" name="year" value="${draft.year||''}" placeholder="Ex: 2023"></div>`;
}
function stepEspecificacoes(draft){
  const isPutter = draft.type==='Putter', isKit = draft.type==='Conjunto/Kit';
  return `<h3 style="font-size:16px;margin-bottom:16px">Especificações</h3>
    <div class="field-row">
      <div class="field"><label>Loft</label><input class="input" type="text" name="loft" value="${escapeHtml(draft.loft||'')}" placeholder="Ex: 10.5°"></div>
      <div class="field"><label>Comprimento da vara</label><input class="input" type="text" name="length" value="${escapeHtml(draft.length||'')}" placeholder='Ex: 45.5&quot; ou Padrão'></div>
    </div>
    <div class="field"><label>Mão</label>${radioCards('hand', HANDS, draft.hand||'Destro')}</div>
    <div class="field-row">
      ${isPutter ? '' : `<div class="field"><label>Flex / dureza da vara</label><select class="input" name="flex"><option value="">—</option>${FLEXES.map(f=>`<option value="${f}" ${draft.flex===f?'selected':''}>${f}</option>`).join('')}</select></div>`}
      <div class="field"><label>Material da vara</label><select class="input" name="shaftMaterial"><option value="">Selecione</option>${SHAFT_MATERIALS.map(f=>`<option value="${f}" ${draft.shaftMaterial===f?'selected':''}>${f}</option>`).join('')}</select></div>
    </div>
    ${!isKit ? '' : `<div class="field"><label>Composição do jogo</label><input class="input" type="text" name="setInfo" value="${escapeHtml(draft.setInfo||'')}" placeholder="Ex: Jogo 5-PW (6 tacos)"></div>`}
    ${isPutter ? '' : `<div class="field"><label>Categoria da cabeça</label><select class="input" name="headCategory"><option value="">—</option>${HEAD_CATEGORY.map(h=>`<option value="${h}" ${draft.headCategory===h?'selected':''}>${h}</option>`).join('')}</select><span class="hint">Usado para calcular a compatibilidade no fitting online. Se não souber, deixe em branco.</span></div>`}`;
}
function stepEstado(draft){
  return `<h3 style="font-size:16px;margin-bottom:6px">Estado de conservação</h3><p class="hint" style="margin-bottom:16px">Avalie cada parte do taco separadamente. Isso é o que diferencia um anúncio confiável.</p>
    <div class="field"><label>Qual o estado da cabeça?</label>${conditionScale('headCondition', draft.headCondition)}</div>
    <div class="field"><label>Qual o estado da vara?</label>${conditionScale('shaftCondition', draft.shaftCondition)}</div>
    <div class="field"><label>Qual o estado do grip?</label>${conditionScale('gripCondition', draft.gripCondition)}</div>`;
}
function stepComplementos(draft){
  return `<h3 style="font-size:16px;margin-bottom:16px">Complementos</h3>
    ${switchField('headcover', !!draft.headcover, 'Acompanha headcover', 'Capa protetora da cabeça do taco')}
    <div class="field"><label>Acessórios / customizações</label><textarea class="input" name="customizations" placeholder="Ex: grip trocado recentemente, peso ajustável...">${escapeHtml(draft.customizations||'')}</textarea></div>
    <div class="field"><label>Observações</label><textarea class="input" name="description" placeholder="Conte a história do taco, motivo da venda, cuidados que teve...">${escapeHtml(draft.description||'')}</textarea></div>`;
}
function feeNote(price){
  const rate = (STORE.settings && STORE.settings.feeRate!=null) ? STORE.settings.feeRate : 0.10;
  const pct = (rate*100).toLocaleString('pt-BR');
  const v = Number(price)||0;
  return v>0
    ? `Quando a venda for concluída, o Gimme Golf fica com ${pct}% do valor do produto: você recebe ${money(Math.round(v*(1-rate)*100)/100)} de ${money(v)}.`
    : `Quando a venda for concluída, o Gimme Golf fica com ${pct}% do valor do produto.`;
}
function stepPreco(draft){
  return `<h3 style="font-size:16px;margin-bottom:16px">Preço</h3>
    <div class="field" style="max-width:240px"><label>Por quanto você quer vender?</label><input class="input" type="number" min="0" step="0.01" name="price" value="${draft.price||''}" placeholder="R$" inputmode="decimal" required></div>
    <p class="hint" data-fee-note style="margin:-4px 0 14px">${feeNote(draft.price)}</p>
    ${switchField('offersAccepted', draft.offersAccepted!==false, 'Aceitar ofertas', 'Compradores poderão propor um valor diferente do anunciado')}`;
}
function previewCardStatic(p){
  return `<div class="pcard" style="cursor:default">
    <div class="pcard-media">${p.photos[0]}</div>
    <div class="pcard-body">
      <div class="pcard-brand">${p.brand||'Marca'}</div>
      <div class="pcard-model">${p.model||'Modelo'}${p.type?' '+p.type:''}</div>
      <div class="pcard-meta">${metaLine(p)}</div>
      <div class="pcard-condition">${conditionLine(p)}</div>
      <div class="pcard-bottom"><div><div class="pcard-price">${money(Number(p.price)||0)}</div><div class="pcard-loc">${icon('mapPin')}${sellerLocation(STORE.currentUserId)}</div></div></div>
    </div>
  </div>`;
}
function stepRevisao(draft){
  const preview = {...draft, id:(WIZARD_EDIT_ID||'preview'), _brandColor: BRAND_COLOR[draft.brand]||'#1B3B2C', condition: draft.headCondition};
  preview.photos = finalizePhotos(preview);
  return `<h3 style="font-size:16px;margin-bottom:6px">Revisão do anúncio</h3><p class="hint" style="margin-bottom:16px">Confira como o comprador vai ver o seu anúncio antes de publicar.</p>
    <div style="max-width:340px">${previewCardStatic(preview)}</div>
    <div style="margin-top:20px">${scorecardBlock({...preview, category:'taco'})}</div>`;
}
const TACO_STEP_FNS = [stepPhotos, stepIdentificacao, stepEspecificacoes, stepEstado, stepComplementos, stepPreco, stepRevisao];

function wizardStepsIndicator(labels, current){
  return `<div class="wizard-steps">${labels.map((s,i)=>{
    const n=i+1; const cls = n<current?'done':n===current?'current':'';
    return `<div class="wizard-step ${cls}"><span class="num">${n<current?icon('check'):n}</span><span class="lbl">${s}</span></div>${i<labels.length-1?'<div class="wizard-connector"></div>':''}`;
  }).join('')}</div>`;
}

function viewWizard(kind, editId, params){
  if(!['taco','bola','sapato'].includes(kind)) return viewNotFound();
  if(editId && !productById(editId)) return viewNotFound();
  if(editId && productById(editId).sellerId!==STORE.currentUserId) return viewNotFound();

  if(kind!=='taco') return viewSimpleForm(kind, editId, params);

  const stepFromUrl = Math.min(7, Math.max(1, Number((params&&params.get('step'))||1)));
  if(WIZARD_KIND!=='taco' || WIZARD_EDIT_ID!==(editId||null)){
    WIZARD_KIND='taco'; WIZARD_EDIT_ID = editId||null;
    WIZARD_DATA = editId ? {...productById(editId)} : defaultDraftFor('taco');
    WIZARD_STEP = 1;
  } else {
    WIZARD_STEP = stepFromUrl;
  }
  const content = TACO_STEP_FNS[WIZARD_STEP-1](WIZARD_DATA);
  return sellerShell('cadastrar', editId?'Editar taco':'Cadastrar taco', `
    <div class="card card-pad">
      ${wizardStepsIndicator(TACO_STEP_LABELS, WIZARD_STEP)}
      <form data-form="wizard-step" data-step="${WIZARD_STEP}" data-kind="taco" data-edit-id="${editId||''}">
        ${content}
        <div class="wizard-actions">
          ${WIZARD_STEP>1?`<button type="submit" class="btn btn-outline" name="dir" value="back">${icon('chevronLeft')}Voltar</button>`:'<span></span>'}
          ${WIZARD_STEP<7?`<button type="submit" class="btn btn-primary" name="dir" value="next">Avançar${icon('chevronRight')}</button>`:`
            <div style="display:flex;gap:10px">
              <button type="submit" class="btn btn-outline" name="dir" value="draft">Salvar rascunho</button>
              <button type="submit" class="btn btn-accent" name="dir" value="publish">Publicar anúncio</button>
            </div>`}
        </div>
      </form>
    </div>
  `);
}

function bolaFields(draft){
  return `<div class="field-row">
      <div class="field"><label>Marca</label><select class="input" name="brand" required><option value="">Selecione</option>${BRANDS.map(b=>`<option value="${b}" ${draft.brand===b?'selected':''}>${b}</option>`).join('')}</select></div>
      <div class="field"><label>Modelo</label><input class="input" type="text" name="model" value="${escapeHtml(draft.model||'')}" placeholder="Ex: Pro V1" required></div>
    </div>
    <div class="field-row">
      <div class="field"><label>Quantidade</label><input class="input" type="number" min="1" name="quantity" value="${draft.quantity||12}" required></div>
      <div class="field"><label>Cor</label><input class="input" type="text" name="color" value="${escapeHtml(draft.color||'')}" placeholder="Ex: Branca" required></div>
    </div>
    <div class="field"><label>Estado de conservação</label>${conditionScale('ballCondition', draft.ballCondition, BALL_CONDITIONS)}</div>`;
}
function sapatoFields(draft){
  return `<div class="field-row">
      <div class="field"><label>Marca</label><select class="input" name="brand" required><option value="">Selecione</option>${BRANDS.map(b=>`<option value="${b}" ${draft.brand===b?'selected':''}>${b}</option>`).join('')}</select></div>
      <div class="field"><label>Modelo</label><input class="input" type="text" name="model" value="${escapeHtml(draft.model||'')}" placeholder="Ex: Pro SL" required></div>
    </div>
    <div class="field-row">
      <div class="field"><label>Número / tamanho</label><select class="input" name="size" required><option value="">Selecione</option>${SHOE_SIZES.map(s=>`<option value="${s}" ${String(draft.size)===String(s)?'selected':''}>${s}</option>`).join('')}</select></div>
      <div class="field"><label>Cor</label><input class="input" type="text" name="color" value="${escapeHtml(draft.color||'')}" placeholder="Ex: Branco" required></div>
    </div>
    <div class="field"><label>Estado de conservação</label>${conditionScale('shoeCondition', draft.shoeCondition)}</div>
    ${switchField('offersAccepted', draft.offersAccepted!==false, 'Aceitar ofertas', 'Compradores poderão propor um valor diferente')}`;
}
function viewSimpleForm(kind, editId, params){
  if(WIZARD_KIND!==kind || WIZARD_EDIT_ID!==(editId||null)){
    WIZARD_KIND = kind; WIZARD_EDIT_ID = editId||null;
    WIZARD_DATA = editId ? {...productById(editId)} : defaultDraftFor(kind);
  }
  const draft = WIZARD_DATA;
  const title = editId ? 'Editar anúncio' : (kind==='bola'?'Cadastrar bolas':'Cadastrar sapato');
  return sellerShell('cadastrar', title, `
    <div class="card card-pad">
      <form data-form="simple-listing" data-kind="${kind}" data-edit-id="${editId||''}">
        <h3 style="font-size:15px;margin-bottom:14px">Fotos</h3>
        ${photoSlotGrid(draft, photoLabelsFor({category:kind}))}
        <h3 style="font-size:15px;margin:24px 0 14px">Detalhes</h3>
        ${kind==='bola'?bolaFields(draft):sapatoFields(draft)}
        <div class="field" style="margin-top:16px"><label>Descrição</label><textarea class="input" name="description" placeholder="Conte mais sobre o estado e a história do produto...">${escapeHtml(draft.description||'')}</textarea></div>
        <div class="field" style="max-width:240px"><label>Preço (R$)</label><input class="input" type="number" min="0" step="0.01" name="price" value="${draft.price||''}" required></div>
        <div style="display:flex;gap:10px;margin-top:8px">
          <button type="submit" class="btn btn-outline" name="dir" value="draft">Salvar rascunho</button>
          <button type="submit" class="btn btn-accent" name="dir" value="publish">Publicar anúncio</button>
        </div>
      </form>
    </div>
  `);
}

/* ============================================================
   FITTING ONLINE
   A guided quiz that derives a recommended club spec profile, then ranks
   every active taco listing against it (nota de aderência). Mirrors the
   taco wizard's state/step idiom (module-level mutable state + a URL step
   param) but the step SEQUENCE is computed per-render from the user's
   tipo-de-taco choice (branching), not a fixed-length array like
   TACO_STEP_FNS — so the progress bar's "Etapa X de Y" always reflects the
   real number of steps for this session.
   ============================================================ */
let FITTING_STEP = null, FITTING_DATA = null;

const HANDICAP_BANDS = [
  {key:'abaixo_0', label:'Abaixo de 0'},
  {key:'0_9', label:'0 a 9'},
  {key:'10_18', label:'10 a 18'},
  {key:'19_25', label:'19 a 25'},
  {key:'acima_25', label:'Acima de 25'},
  {key:'sem_handicap', label:'Não tenho handicap'},
];
// "Não tenho handicap" is stored as its own band (so it highlights on its
// own card) but is treated exactly like "Acima de 25" by every derivation.
function handicapTier(data){ return data.handicapBand==='sem_handicap' ? 'acima_25' : (data.handicapBand||'10_18'); }

function defaultFittingData(){
  return {
    tipos: [], hand:'Destro', age:35, heightCm:175, heightUnit:'cm',
    handicapBand:'10_18',
    iron7Distance:140, iron7Unknown:false, distanceUnit:'m',
    ballFlightCurrent:'media', ballFlightCurrentUnknown:false,
    ballFlightDesired:'media', ballFlightDesiredUnknown:false,
    priority:0,
  };
}
function fittingIsPutterOnly(data){ return data.tipos.length===1 && data.tipos[0]==='putter'; }
// Putter-only shopping doesn't need the distance/ball-flight questions —
// those drive flex and loft/launch recommendations that don't meaningfully
// apply to a putter (per spec, putter-specific fitting is out of scope).
function fittingStepSequence(data){
  const steps = ['tipos','sobre','handicap'];
  if(!fittingIsPutterOnly(data)) steps.push('distancia','altura-bola');
  steps.push('prioridade');
  return steps;
}
function ensureFittingData(){
  if(!FITTING_DATA){
    FITTING_DATA = (STORE.fittingDraft && typeof STORE.fittingDraft==='object') ? {...defaultFittingData(), ...STORE.fittingDraft} : defaultFittingData();
  }
}
// Persisted on every step so a page reload never loses in-progress answers
// (unlike the taco/bola/sapato wizards, which only persist on publish).
function saveFittingDraft(){ STORE.fittingDraft = {...FITTING_DATA}; saveState(); }

function trajectorySvg(level, active){
  const curves = {baixa:'M4 30 Q 30 24, 60 28', media:'M4 30 Q 30 2, 60 28', alta:'M4 30 Q 20 -10, 60 28'};
  const color = active ? 'var(--color-primary)' : 'var(--color-border-strong)';
  return `<svg viewBox="-4 -16 68 50" fill="none"><path d="M2 30h58" stroke="var(--color-border)" stroke-width="1"/><path d="${curves[level]}" stroke="${color}" stroke-width="2.6" stroke-linecap="round" fill="none"/><circle cx="4" cy="30" r="2.4" fill="${color}"/></svg>`;
}
function trajCard(name, level, label, current){
  const active = current===level;
  return `<label class="traj-card ${active?'active':''}"><input type="radio" name="${name}" value="${level}" ${active?'checked':''}>${trajectorySvg(level,active)}<span>${label}</span></label>`;
}
function trajGroup(name, title, current){
  return `<div class="traj-group"><h4>${title}</h4><div class="traj-cards">
    ${trajCard(name,'baixa','Baixa',current)}
    ${trajCard(name,'media','Média',current)}
    ${trajCard(name,'alta','Alta',current)}
  </div></div>`;
}

/* ---------- step screens ---------- */
const FIT_TIPO_ART = {kit:['kit_a','sand'], ferro:['iron_a','mint'], driver:['driver_a','butter'], putter:['putter_a','blush']};
const FIT_STEP_ART = {
  tipos:['kit_a','sand','O que você procura'], sobre:['putter_b','blush','Sobre você'], handicap:['iron_a','mint','Seu nível'],
  distancia:['iron_c','sky','Sua distância'], 'altura-bola':['ball_tee','lilac','Seu voo de bola'], prioridade:['driver_b','butter','Sua prioridade'],
};
function fitStepTipos(data){
  const cards = FITTING_TIPOS.map(t=>{
    const checked = data.tipos.includes(t.key);
    const [img, plate] = FIT_TIPO_ART[t.key] || ['driver_a','butter'];
    return `<label class="radio-card ${checked?'active':''}"><input type="checkbox" name="tipos" value="${t.key}" data-onchange="fit-tipos-change" ${checked?'checked':''}><span class="pick-img" style="--plate:var(--plate-${plate})"><img src="${IMG(img)}" alt=""></span><span>${escapeHtml(t.label)}</span></label>`;
  }).join('');
  return `<h3 style="font-size:19px;margin-bottom:6px">Quais tacos você procura?</h3>
    <p class="hint" style="margin-bottom:18px">Selecione um ou mais. Isso ajusta as próximas perguntas ao que você realmente está buscando.</p>
    <div class="radio-cards pick-cards">${cards}</div>`;
}
function fitStepSobre(data){
  const totalIn = Math.round(data.heightCm/2.54);
  const ft = Math.floor(totalIn/12), inch = totalIn%12;
  const isFt = data.heightUnit==='ft';
  return `<h3 style="font-size:19px;margin-bottom:18px">Sobre você</h3>
    <div class="field"><label>Mão</label>${radioCards('hand', HANDS, data.hand)}</div>
    <div class="field" style="max-width:160px"><label>Idade</label><input class="input" type="number" name="age" min="8" max="99" value="${data.age}"></div>
    <div class="field">
      <label>Altura</label>
      <div class="chip-row" style="margin-bottom:10px">
        <label class="chip" style="position:relative"><input type="radio" name="heightUnit" value="cm" ${!isFt?'checked':''} style="position:absolute;opacity:0">cm</label>
        <label class="chip" style="position:relative"><input type="radio" name="heightUnit" value="ft" ${isFt?'checked':''} style="position:absolute;opacity:0">ft / in</label>
      </div>
      <div class="height-cm" style="max-width:160px"><input class="input" type="number" name="heightCm" min="120" max="220" value="${data.heightCm}" placeholder="cm"></div>
      <div class="height-ftin field-row" style="max-width:280px">
        <input class="input" type="number" name="heightFt" min="3" max="7" value="${ft}" placeholder="pés">
        <input class="input" type="number" name="heightIn" min="0" max="11" value="${inch}" placeholder="polegadas">
      </div>
    </div>`;
}
function fitStepHandicap(data){
  const cards = HANDICAP_BANDS.map(h=>{
    const active = data.handicapBand===h.key;
    return `<label class="radio-card ${active?'active':''}"><input type="radio" name="handicapBand" value="${h.key}" ${active?'checked':''}><span>${escapeHtml(h.label)}</span></label>`;
  }).join('');
  return `<h3 style="font-size:19px;margin-bottom:6px">Qual seu handicap?</h3>
    <p class="hint" style="margin-bottom:18px">Se não joga com handicap oficial, escolha a opção mais próxima do seu nível.</p>
    <div class="radio-cards">${cards}</div>`;
}
function fitStepDistancia(data){
  const unit = data.distanceUnit||'m';
  const isYd = unit==='yd';
  const meters = data.iron7Distance||140;
  const display = isYd ? Math.round(meters/0.9144) : meters;
  return `<h3 style="font-size:19px;margin-bottom:6px">Qual a distância do seu ferro 7?</h3>
    <p class="hint" style="margin-bottom:18px">A distância média que a bola percorre com o ferro 7, do tee até onde ela para.</p>
    <div class="slider-value" id="fit-distance-value">${display}<small>${isYd?'jardas':'metros'}</small></div>
    <input type="range" class="slider" name="iron7Distance" min="80" max="200" step="1" value="${meters}" data-oninput="fit-distance-input">
    <div class="slider-scale"><span>80 m</span><span>200 m</span></div>
    <div class="chip-row" style="justify-content:center;margin-top:16px">
      <label class="chip" style="position:relative"><input type="radio" name="distanceUnit" value="m" data-onchange="fit-distance-input" ${!isYd?'checked':''} style="position:absolute;opacity:0">Metros</label>
      <label class="chip" style="position:relative"><input type="radio" name="distanceUnit" value="yd" data-onchange="fit-distance-input" ${isYd?'checked':''} style="position:absolute;opacity:0">Jardas</label>
    </div>
    <div class="fit-step-exit"><label class="link-skip"><input type="checkbox" name="iron7Unknown" value="1" ${data.iron7Unknown?'checked':''}>Não sei</label></div>`;
}
function fitStepAlturaBola(data){
  return `<h3 style="font-size:19px;margin-bottom:18px">Altura da bola</h3>
    ${trajGroup('ballFlightCurrent','Como sua bola voa hoje?', data.ballFlightCurrentUnknown?null:data.ballFlightCurrent)}
    <div style="text-align:center;margin:-10px 0 24px"><label class="link-skip"><input type="checkbox" name="ballFlightCurrentUnknown" value="1" ${data.ballFlightCurrentUnknown?'checked':''}>Não sei</label></div>
    ${trajGroup('ballFlightDesired','Como você gostaria que ela voasse?', data.ballFlightDesiredUnknown?null:data.ballFlightDesired)}
    <div style="text-align:center;margin-top:-10px"><label class="link-skip"><input type="checkbox" name="ballFlightDesiredUnknown" value="1" ${data.ballFlightDesiredUnknown?'checked':''}>Não sei</label></div>`;
}
function fitStepPrioridade(data){
  return `<h3 style="font-size:19px;margin-bottom:18px">O que você mais valoriza no taco?</h3>
    <div class="priority-row">
      <div class="priority-pole">Me ajudar a errar menos<small>mais tolerância nos erros</small></div>
      <div class="priority-track"><input type="range" class="slider" name="priority" min="-50" max="50" step="1" value="${data.priority}"></div>
      <div class="priority-pole right">Ter mais controle sobre a bola<small>mais precisão nas tacadas</small></div>
    </div>`;
}
const FITTING_STEP_FNS = {
  tipos: fitStepTipos, sobre: fitStepSobre, handicap: fitStepHandicap,
  distancia: fitStepDistancia, 'altura-bola': fitStepAlturaBola, prioridade: fitStepPrioridade,
};

function fittingCollectStep(form, step, data){
  if(step==='tipos'){
    data.tipos = qsa('input[name="tipos"]:checked', form).map(el=>el.value);
  } else if(step==='sobre'){
    data.hand = fv(form,'hand')||data.hand;
    const ageN = Number(fv(form,'age')); if(ageN) data.age = ageN;
    const unit = fv(form,'heightUnit')||'cm';
    data.heightUnit = unit;
    if(unit==='ft'){
      const ft = Number(fv(form,'heightFt'))||0, inch = Number(fv(form,'heightIn'))||0;
      if(ft||inch) data.heightCm = Math.round((ft*12+inch)*2.54);
    } else {
      const cm = Number(fv(form,'heightCm')); if(cm) data.heightCm = cm;
    }
  } else if(step==='handicap'){
    data.handicapBand = fv(form,'handicapBand')||data.handicapBand;
  } else if(step==='distancia'){
    data.distanceUnit = fv(form,'distanceUnit')||data.distanceUnit||'m';
    const raw = Number(fv(form,'iron7Distance'));
    if(raw) data.iron7Distance = raw;
    data.iron7Unknown = !!(form.elements.namedItem('iron7Unknown') && form.elements.namedItem('iron7Unknown').checked);
  } else if(step==='altura-bola'){
    const cur = fv(form,'ballFlightCurrent'); if(cur) data.ballFlightCurrent = cur;
    const des = fv(form,'ballFlightDesired'); if(des) data.ballFlightDesired = des;
    data.ballFlightCurrentUnknown = !!(form.elements.namedItem('ballFlightCurrentUnknown') && form.elements.namedItem('ballFlightCurrentUnknown').checked);
    data.ballFlightDesiredUnknown = !!(form.elements.namedItem('ballFlightDesiredUnknown') && form.elements.namedItem('ballFlightDesiredUnknown').checked);
  } else if(step==='prioridade'){
    const raw = Number(fv(form,'priority'));
    if(!isNaN(raw)) data.priority = raw;
  }
}

/* ---------- v1 recommendation heuristic ---------- */
function fittingDeriveFlex(data){
  if(!data.iron7Unknown && data.iron7Distance){
    const d = data.iron7Distance;
    if(d<=110) return {flex:'Senior', why:`Seu ferro 7 percorre cerca de ${d} m, faixa típica de quem se beneficia de uma haste mais flexível (Senior).`};
    if(d<=135) return {flex:'Regular', why:`Seu ferro 7 percorre cerca de ${d} m, faixa típica de haste Regular.`};
    if(d<=155) return {flex:'Stiff', why:`Seu ferro 7 percorre cerca de ${d} m, faixa típica de quem se beneficia de haste Stiff.`};
    return {flex:'X-Stiff', why:`Seu ferro 7 percorre cerca de ${d} m, faixa típica de haste Extra Stiff.`};
  }
  const tier = handicapTier(data);
  if(data.age>=60 || tier==='acima_25') return {flex:'Senior', why:'Sem a distância do seu ferro 7, usamos sua idade e handicap: uma haste mais flexível tende a ajudar.'};
  return {flex:'Regular', why:'Sem a distância do seu ferro 7, usamos um ponto de partida seguro: haste Regular.'};
}
function fittingDeriveLength(data){
  const h = data.heightCm||175;
  if(h<=170) return {offset:-1, label:'Padrão −0,5"', why:`Com ${h} cm de altura, uma vara levemente mais curta costuma encaixar melhor.`};
  if(h<=183) return {offset:0, label:'Padrão', why:`Com ${h} cm de altura, o comprimento padrão de fábrica já tende a encaixar bem.`};
  if(h<=190) return {offset:1, label:'Padrão +0,5"', why:`Com ${h} cm de altura, meia polegada a mais no comprimento tende a ajudar.`};
  return {offset:2, label:'Padrão +1"', why:`Com ${h} cm de altura, uma vara mais longa tende a encaixar melhor.`};
}
function fittingDeriveHeadCategory(data){
  const tierIndex = {abaixo_0:3.4, '0_9':2.8, '10_18':2, '19_25':1, acima_25:0};
  const tier = handicapTier(data);
  let idx = tierIndex[tier]!==undefined ? tierIndex[tier] : 2;
  idx += (data.priority||0)/100*1.6;
  idx = Math.max(0, Math.min(HEAD_CATEGORY.length-1, Math.round(idx)));
  const cat = HEAD_CATEGORY[idx];
  const lean = (data.priority||0)<-10?'mais tolerância a erros':(data.priority||0)>10?'mais controle sobre a bola':'um equilíbrio entre os dois';
  return {category:cat, why:`Seu handicap e sua preferência por ${lean} apontam para cabeças ${cat}.`};
}
function fittingDeriveLoft(data){
  const levelIdx = {baixa:0, media:1, alta:2};
  const curKnown = !data.ballFlightCurrentUnknown, desKnown = !data.ballFlightDesiredUnknown;
  if(curKnown && desKnown && data.ballFlightCurrent!==data.ballFlightDesired){
    const cur = levelIdx[data.ballFlightCurrent], des = levelIdx[data.ballFlightDesired];
    if(des>cur) return {min:10.5, max:13, lancamento:'médio-alto', why:'Você quer uma bola mais alta do que tem hoje: mais loft e lançamento médio-alto ajudam a subir a trajetória.'};
    return {min:7.5, max:9, lancamento:'baixo', why:'Você quer uma bola mais baixa do que tem hoje: menos loft e lançamento baixo ajudam a reduzir a altura.'};
  }
  return {min:9, max:10.5, lancamento:'médio', why:'Sem uma preferência clara de altura de bola, uma faixa de loft neutra é o ponto de partida mais seguro.'};
}
function finalizeFittingProfile(){
  const data = FITTING_DATA;
  const flexR = fittingDeriveFlex(data);
  const lenR = fittingDeriveLength(data);
  const headR = fittingDeriveHeadCategory(data);
  const loftR = fittingDeriveLoft(data);
  STORE.fittingProfile = {
    tipos: [...data.tipos],
    hand: data.hand,
    flex: flexR.flex, flexWhy: flexR.why,
    lengthOffset: lenR.offset, lengthLabel: lenR.label, lengthWhy: lenR.why,
    headCategory: headR.category, headCategoryWhy: headR.why,
    loftMin: loftR.min, loftMax: loftR.max, lancamento: loftR.lancamento, loftWhy: loftR.why,
    computedAt: new Date().toISOString(),
  };
  STORE.fittingAlert = false;
  saveState();
}

/* ---------- nota de aderência (listing ranking) ---------- */
const STANDARD_LENGTH_IN = {Driver:45, Madeira:43, Híbrido:40.5, Wedge:35.5, Putter:34};
function parseListingLengthOffset(p){
  const raw = String(p.length||'').trim();
  if(!raw) return {offset:0, known:false};
  const padraoMatch = raw.match(/padr[aã]o\s*([+-]\s*[\d.,]+)?/i);
  if(padraoMatch){
    if(!padraoMatch[1]) return {offset:0, known:true};
    const n = parseFloat(padraoMatch[1].replace(/\s/g,'').replace(',','.'));
    return {offset: Math.round(n/0.5), known:true};
  }
  const inMatch = raw.match(/([\d.,]+)\s*"/);
  if(inMatch){
    const val = parseFloat(inMatch[1].replace(',','.'));
    const std = STANDARD_LENGTH_IN[p.type];
    if(std!=null) return {offset: Math.round((val-std)/0.5), known:true};
  }
  return {offset:0, known:false};
}
function flexDistance(a,b){
  const ia = FLEX_ORDER.indexOf(a), ib = FLEX_ORDER.indexOf(b);
  if(ia<0 || ib<0) return 2;
  return Math.abs(ia-ib);
}
function headCategoryDistance(a,b){
  const ia = HEAD_CATEGORY.indexOf(a), ib = HEAD_CATEGORY.indexOf(b);
  if(ia<0 || ib<0) return null;
  return Math.abs(ia-ib);
}
// Weights are intentionally gathered in one place (not scattered through the
// function) so they're easy to recalibrate later against real click/purchase
// data, per spec ("pesos devem ser configuráveis").
const FITTING_WEIGHTS = {flex:.35, head:.30, tipo:.20, length:.10, loft:.05};
function scoreListingAgainstProfile(p, profile){
  if(p.hand && profile.hand && p.hand!==profile.hand) return null; // mão: único filtro obrigatório

  let flexScore;
  if(!p.flex) flexScore = 0.6;
  else { const d = flexDistance(p.flex, profile.flex); flexScore = d===0?1:d===1?0.5:0; }

  let headScore;
  if(!p.headCategory) headScore = 0.5;
  else { const d = headCategoryDistance(p.headCategory, profile.headCategory); headScore = d===0?1:d===1?0.5:0; }

  const typeMatch = (profile.tipos||[]).some(key=>{ const t = FITTING_TIPOS.find(x=>x.key===key); return t && t.clubType===p.type; });
  const typeScore = typeMatch ? 1 : 0;

  const lenInfo = parseListingLengthOffset(p);
  let lengthScore, adjustableLength=false;
  if(!lenInfo.known) lengthScore = 0.6;
  else {
    const diff = Math.abs(lenInfo.offset - profile.lengthOffset);
    if(diff===0) lengthScore = 1;
    else { adjustableLength = true; lengthScore = diff===1 ? 0.7 : 0.6; } // comprimento é ajustável por um club builder — penalidade reduzida
  }

  let loftScore, adjustableLoft=false;
  if(p.type!=='Driver') loftScore = 1; // critério "Loft (drivers)" só se aplica a drivers
  else {
    const loftNum = p.loft!=null ? parseFloat(String(p.loft).replace(',','.')) : NaN;
    if(isNaN(loftNum)) loftScore = 0.6;
    else if(loftNum>=profile.loftMin && loftNum<=profile.loftMax) loftScore = 1;
    else { adjustableLoft = true; loftScore = 0.6; } // muitos drivers têm loft regulável no hosel — penalidade reduzida
  }

  const w = FITTING_WEIGHTS;
  const score = flexScore*w.flex + headScore*w.head + typeScore*w.tipo + lengthScore*w.length + loftScore*w.loft;
  return {product:p, score:Math.round(score*100), flexScore, headScore, typeScore, lengthScore, loftScore, adjustableLength, adjustableLoft};
}
function scoreAllTacosForProfile(profile){
  const list = STORE.products.filter(p=>p.category==='taco' && p.status==='ativo');
  return list.map(p=>scoreListingAgainstProfile(p, profile)).filter(Boolean).sort((a,b)=>b.score-a.score);
}
function fitDiffNote(r, profile){
  const losses = [
    {weight:FITTING_WEIGHTS.flex, score:r.flexScore, text: r.product.flex ? `Haste ${r.product.flex}, ${flexDistance(r.product.flex,profile.flex)>=2?'bem diferente':'um flex abaixo ou acima'} do sugerido (${profile.flex})` : 'Flex da haste não informado no anúncio'},
    {weight:FITTING_WEIGHTS.head, score:r.headScore, text: r.product.headCategory ? `Cabeça ${r.product.headCategory}, categoria diferente da sugerida (${profile.headCategory})` : 'Categoria da cabeça não informada no anúncio'},
    {weight:FITTING_WEIGHTS.tipo, score:r.typeScore, text: `Tipo ${r.product.type} fora da sua seleção de tacos`},
    {weight:FITTING_WEIGHTS.length, score:r.lengthScore, text: 'Comprimento diferente do sugerido'},
    {weight:FITTING_WEIGHTS.loft, score:r.loftScore, text: 'Loft fora da faixa sugerida'},
  ];
  losses.forEach(l=> l.lost = (1-l.score)*l.weight);
  losses.sort((a,b)=>b.lost-a.lost);
  return losses[0].lost>0.01 ? losses[0].text : '';
}
function fitAdjustableNote(r){
  const notes=[];
  if(r.adjustableLength) notes.push('comprimento');
  if(r.adjustableLoft) notes.push('loft');
  return notes.length ? `Ajustável por um club builder (${notes.join(' e ')})` : '';
}

/* ---------- entry points ---------- */
function fittingBannerHtml(){
  if(STORE.fittingProfile){
    return `<a href="#/fitting?step=resultado" class="fitting-banner reminder">
      <div class="fb-text">
        <span class="eyebrow">${icon('flag')} Fitting online</span>
        <h2>Seu perfil de fitting está salvo: veja os tacos recomendados</h2>
      </div>
      <span class="btn btn-outline btn-sm">Ver recomendações${icon('arrowRight')}</span>
    </a>`;
  }
  return `<div class="fitting-banner" data-tilt>
    <div class="fb-text">
      <span class="eyebrow">${icon('flag')} Fitting online</span>
      <h2>Não sabe qual taco é o seu?</h2>
      <p>Responda 6 perguntas sobre o seu jogo e veja os tacos à venda que combinam com você, ordenados pela nota de aderência.</p>
      <a href="#/fitting" class="btn btn-accent">Fazer meu fitting${icon('arrowRight')}</a>
      <div class="fb-facts"><div><b>6</b>perguntas</div><div><b>2 min</b>para responder</div><div><b>R$ 0</b>e sem cadastro</div></div>
    </div>
    <div class="fb-visual"><img src="${IMG('kit_a')}" alt="" loading="lazy"></div>
  </div>`;
}
function fittingPromoCardHtml(){
  return `<a href="#/fitting" class="promo-fitting-card">${icon('flag')}<b>Não sabe qual flex escolher?</b><span>Faça o fitting e veja os tacos que combinam com você</span></a>`;
}
// Used by viewSearch() in place of productGrid() so the fitting promo card
// (max once per page) and, when sorted by "Combina comigo", the per-card
// compatibility badge can be spliced in without touching productGrid()
// itself (which is reused on favorites/seller listings where neither applies).
function searchResultsGrid(list, opts){
  opts = opts||{};
  const cards = list.map(p=>{
    const sc = opts.scores ? opts.scores[p.id] : null;
    if(sc==null) return productCard(p);
    return `<div class="fit-pcard-wrap"><span class="fit-score-badge ${sc>=85?'ideal':sc>=60?'proximo':''}">${sc}% compatível</span>${productCard(p)}</div>`;
  });
  if(!cards.length) return noResultsState();
  if(opts.showPromo) cards.splice(Math.min(2,cards.length), 0, fittingPromoCardHtml());
  return `<div class="grid-products">${cards.join('')}</div>`;
}
function fitProductGrid(results, tier){
  if(!results.length) return '';
  const cards = results.map(r=>{
    const badgeCls = tier==='ideal'?'ideal':tier==='proximo'?'proximo':'';
    const badgeText = tier==='ideal' ? `Combina com você · ${r.score}%` : `${r.score}% compatível`;
    const diff = tier==='proximo' ? fitDiffNote(r, STORE.fittingProfile) : '';
    const adj = fitAdjustableNote(r);
    return `<div class="fit-pcard-wrap">
      <span class="fit-score-badge ${badgeCls}">${escapeHtml(badgeText)}</span>
      ${productCard(r.product)}
      ${diff?`<div class="fit-diff-note">${escapeHtml(diff)}</div>`:''}
      ${adj?`<div class="fit-adjustable-note">${icon('edit')}${escapeHtml(adj)}</div>`:''}
    </div>`;
  }).join('');
  return `<div class="grid-products">${cards}</div>`;
}

/* ---------- progress bar + step shell ---------- */
function fitProgressHtml(stepName, data){
  const seq = fittingStepSequence(data);
  const idx = Math.max(0, seq.indexOf(stepName));
  const total = seq.length;
  // idx/total (not idx/(total-1)) so the ball only reaches the flag once the
  // LAST question is actually submitted — while answering it, it's still
  // visibly short of the hole.
  const pct = Math.round((idx/total)*100);
  return `<div class="fit-progress-wrap">
    <div class="fit-progress-track">
      <div class="fit-progress-fill" style="width:${pct}%"></div>
      <div class="fit-progress-ball" style="left:${pct}%">${icon('ballIcon')}</div>
    </div>
    <span class="fit-progress-flag">${icon('flag')}</span>
    <span class="fit-progress-label">Etapa ${idx+1} de ${total}</span>
  </div>`;
}

function viewFitting(params){
  ensureFittingData();
  const stepParam = params && params.get('step');
  if(stepParam==='resultado'){
    if(!STORE.fittingProfile){ go('#/fitting'); return ''; }
    return viewFittingResult();
  }
  const seq = fittingStepSequence(FITTING_DATA);
  const step = (stepParam && seq.includes(stepParam)) ? stepParam : seq[0];
  FITTING_STEP = step;
  const idx = seq.indexOf(step);
  const isLast = idx===seq.length-1;
  const content = FITTING_STEP_FNS[step](FITTING_DATA);
  const nextDisabled = step==='tipos' && FITTING_DATA.tipos.length===0;
  return section(`
    <div class="wrap section-tight">
     <div class="fit-layout">
      <aside class="fit-side" style="--plate:var(--plate-${FIT_STEP_ART[step][1]})" data-tilt>
        <img src="${IMG(FIT_STEP_ART[step][0])}" alt="">
        <span class="tag">${icon('flag')} Fitting online</span>
        <span class="count">${String(idx+1).padStart(2,'0')}<small>/ ${String(seq.length).padStart(2,'0')}</small></span>
        <span class="name">${FIT_STEP_ART[step][2]}</span>
      </aside>
      <div class="fit-main">
      ${fitProgressHtml(step, FITTING_DATA)}
      <div class="card card-pad">
        <form data-form="fitting-step" data-step="${step}">
          ${content}
          <div class="wizard-actions">
            ${idx>0?`<button type="submit" class="icon-btn" style="border:1px solid var(--color-border-strong)" name="dir" value="back" aria-label="Voltar">${icon('chevronLeft')}</button>`:'<span></span>'}
            <button type="submit" class="btn btn-primary" name="dir" value="next" ${nextDisabled?'disabled':''}>${isLast?'Ver meu perfil de taco':'Continuar'}${icon('chevronRight')}</button>
          </div>
        </form>
      </div>
      <div class="fit-step-exit"><a href="#/busca?cat=taco" style="font-size:12.5px;color:var(--color-ink-faint);text-decoration:underline">Pular e ver todos os tacos</a></div>
      </div>
     </div>
    </div>
  `);
}

function viewFittingResult(){
  const profile = STORE.fittingProfile;
  const scored = scoreAllTacosForProfile(profile);
  const ideais = scored.filter(r=>r.score>=85);
  const proximos = scored.filter(r=>r.score>=60 && r.score<85);
  const outros = scored.filter(r=>r.score<60);
  const tipoLabels = (profile.tipos||[]).map(k=>{ const t=FITTING_TIPOS.find(x=>x.key===k); return t?t.label:null; }).filter(Boolean).join(', ');
  const scoreRows = [
    ['Flex da haste', profile.flex, profile.flexWhy],
    ['Comprimento', profile.lengthLabel, profile.lengthWhy],
    ['Categoria da cabeça', profile.headCategory, profile.headCategoryWhy],
    ['Loft sugerido (driver)', `${profile.loftMin}° a ${profile.loftMax}°`, profile.loftWhy],
    ['Mão', profile.hand, 'Direto da sua resposta no fitting.'],
  ];
  return section(`
    <div class="wrap page-head"><h1>Seu perfil de taco</h1><p style="color:var(--color-ink-muted);margin-top:6px">${tipoLabels?('Baseado no que você procura: '+tipoLabels):'Baseado nas suas respostas do fitting.'}</p></div>
    <div class="wrap section-tight">
      <div class="scorecard">
        <div class="scorecard-title">Perfil recomendado</div>
        ${scoreRows.map(([l,v,why])=>`<div class="spec-row"><span class="spec-label">${l}</span><span class="spec-value">${escapeHtml(v)}<span class="spec-why">${escapeHtml(why)}</span></span></div>`).join('')}
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin:20px 0 8px">
        <button class="btn btn-outline btn-sm" data-action="refazer-fitting">${icon('clock')}Refazer fitting</button>
        <button class="btn btn-outline btn-sm" data-action="save-fitting-profile">${icon('checkCircle')}Salvar perfil</button>
        <button class="btn btn-outline btn-sm" data-action="talk-club-builder">${icon('message')}Falar com um club builder</button>
      </div>
      <p class="hint" style="margin:6px 0 30px">O fitting online é uma orientação inicial e não substitui um fitting presencial.</p>

      ${!ideais.length ? `<div class="fit-empty-ideal">Ainda não temos um taco com todas as suas especificações. Estes são os mais próximos, e você pode receber um alerta quando aparecer o ideal.<br><button class="btn btn-accent btn-sm" style="margin-top:12px" data-action="save-fitting-alert">${icon('flag')}Me avise quando aparecer um taco ideal</button></div>` : ''}

      ${ideais.length ? `<div class="fit-tier-head"><h3>Ideais para você</h3><p>Combinam de perto com o seu perfil recomendado.</p></div>${fitProductGrid(ideais,'ideal')}` : ''}
      ${proximos.length ? `<div class="fit-tier-head"><h3>Muito próximos</h3><p>Boas opções, com pequenas diferenças do seu perfil ideal.</p></div>${fitProductGrid(proximos,'proximo')}` : ''}
      ${outros.length ? `<div class="fit-tier-head"><h3>Outros tacos para o seu jogo</h3><p>Compatibilidade mais baixa, ordenados do mais para o menos aderente.</p></div>${fitProductGrid(outros,'outro')}` : ''}
      ${!scored.length ? emptyState('inbox','Nenhum taco ativo no momento','Volte em breve. Novos anúncios aparecem por aqui o tempo todo.') : ''}
    </div>
  `);
}

/* ============================================================
   VIEW: SELLER PORTAL
   ============================================================ */
function sellerShell(activeKey, title, innerHtml){
  const user = currentUser();
  const pendingQ = pendingQuestionsForSeller(user.id);
  const pendingO = pendingOffersForSeller(user.id);
  const items = [
    {key:'geral', href:'#/vendedor', label:'Visão geral', ic:'grid'},
    {key:'anuncios', href:'#/vendedor/anuncios', label:'Meus anúncios', ic:'tag'},
    {key:'cadastrar', href:'#/vendedor/cadastrar', label:'Cadastrar produto', ic:'plus'},
    {key:'vendas', href:'#/vendedor/vendas', label:'Vendas', ic:'box'},
    {key:'perguntas', href:'#/vendedor/perguntas', label:'Perguntas', ic:'message', cnt:pendingQ},
    {key:'ofertas', href:'#/vendedor/ofertas', label:'Ofertas', ic:'tag', cnt:pendingO},
    {key:'perfil', href:'#/perfil', label:'Perfil', ic:'user'},
  ];
  return section(`
    <div class="wrap page-head"><h1>${title}</h1></div>
    <div class="wrap dash-grid section-tight">
      <nav class="dash-side">
        ${items.map(it=>`<a href="${it.href}" class="dash-link ${it.key===activeKey?'active':''}">${icon(it.ic)}${it.label}${it.cnt?`<span class="cnt">${it.cnt}</span>`:''}</a>`).join('')}
      </nav>
      <div>${innerHtml}</div>
    </div>
  `);
}

function orderRow(o, role){
  const p = productById(o.productId);
  const counterpart = role==='seller' ? sellerById(o.buyerId) : sellerById(o.sellerId);
  const label = role==='seller' ? 'Comprador' : 'Vendedor';
  const href = role==='seller' ? '#/vendedor/vendas/'+o.id : '#/compras/'+o.id;
  return `<a href="${href}" class="row-card" style="text-decoration:none;color:inherit">
    <div class="thumb">${p?p.photos[0]:''}</div>
    <div class="info">
      <div class="title">${p? p.brand+' '+p.model : 'Produto removido'}</div>
      <div class="sub">${label}: ${counterpart?counterpart.name:'—'} · ${fmtDate(o.date)} · Pedido ${o.id}</div>
      <div style="margin-top:4px">${orderPill(o)}</div>
      ${o.deliveryMethod==='correios' && o.trackingCode ? `<div class="mono" style="font-size:11.5px;color:var(--color-ink-muted);margin-top:4px">Rastreamento: ${escapeHtml(o.trackingCode)} · <span style="text-decoration:underline">Acompanhar entrega</span></div>` : ''}
    </div>
    <div class="price mono">${money(o.price+o.freight)}</div>
  </a>`;
}

function viewSellerDashboard(){
  const user = currentUser();
  const listings = sellerListings(user.id);
  const pendingQ = pendingQuestionsForSeller(user.id);
  const pendingO = pendingOffersForSeller(user.id);
  const recentOrders = ordersAsSeller(user.id).slice(0,3);
  let pend = [];
  Object.keys(STORE.questions).forEach(pid=>{
    const p = productById(pid);
    if(p && p.sellerId===user.id) STORE.questions[pid].forEach(q=>{ if(!q.answer) pend.push({...q, productId:pid}); });
  });
  pend.sort((a,b)=>b.date.localeCompare(a.date));

  return sellerShell('geral', 'Visão geral', `
    <div class="card card-pad" style="margin-bottom:22px;background:var(--color-primary-soft);border:none">
      <div style="font-family:var(--font-display);font-size:21px;font-weight:600">Olá, ${escapeHtml(user.name.split(' ')[0])}</div>
      <p style="font-size:13px;color:var(--color-ink-muted);margin-top:4px">Aqui está um resumo da sua loja no Gimme Golf Shop.</p>
    </div>
    <div class="stat-row">
      <div class="stat-tile"><div class="n mono">${listings.filter(p=>p.status==='ativo').length}</div><div class="l">Anúncios ativos</div></div>
      <div class="stat-tile"><div class="n mono">${listings.filter(p=>p.status==='vendido').length}</div><div class="l">Produtos vendidos</div></div>
      <div class="stat-tile"><div class="n mono">${listings.filter(p=>p.status==='pausado').length}</div><div class="l">Produtos pausados</div></div>
      <div class="stat-tile"><div class="n mono">${pendingQ}</div><div class="l">Perguntas pendentes</div></div>
      <div class="stat-tile"><div class="n mono">${pendingO}</div><div class="l">Ofertas recebidas</div></div>
    </div>
    <div class="section-head"><h2 style="font-size:17px">Vendas recentes</h2><a class="link-more" href="#/vendedor/vendas">Ver todas</a></div>
    ${recentOrders.length? recentOrders.map(o=>orderRow(o,'seller')).join('') : emptyState('box','Nenhuma venda ainda','Quando alguém comprar um dos seus anúncios, o pedido aparece aqui.')}
    <div class="section-head" style="margin-top:28px"><h2 style="font-size:17px">Perguntas pendentes</h2><a class="link-more" href="#/vendedor/perguntas">Ver todas</a></div>
    ${pend.length? pend.slice(0,3).map(q=>`<div class="row-card"><div class="info"><div class="title">${escapeHtml(q.buyer)} perguntou sobre ${productById(q.productId).brand} ${productById(q.productId).model}</div><div class="sub">"${escapeHtml(q.text)}" · ${fmtDate(q.date)}</div></div><a href="#/produto/${q.productId}" class="btn btn-outline btn-sm">Responder</a></div>`).join('') : emptyState('message','Você não possui perguntas pendentes.','Quando um comprador perguntar, a dúvida aparece aqui para você responder.')}
  `);
}

function listingRowActions(p){
  const editHref = `#/vendedor/cadastrar/${p.category}/${p.id}`;
  const del = `<button class="btn btn-danger-outline btn-sm" data-action="delete-listing" data-id="${p.id}">${icon('trash')}Excluir</button>`;
  if(p.status==='ativo') return `<a href="${editHref}" class="btn btn-outline btn-sm">${icon('edit')}Editar</a><button class="btn btn-outline btn-sm" data-action="set-status" data-id="${p.id}" data-status="pausado">${icon('pause')}Pausar anúncio</button>${del}`;
  if(p.status==='pausado') return `<a href="${editHref}" class="btn btn-outline btn-sm">${icon('edit')}Editar</a><button class="btn btn-primary btn-sm" data-action="set-status" data-id="${p.id}" data-status="ativo">${icon('play')}Reativar anúncio</button>${del}`;
  if(p.status==='rascunho') return `<a href="${editHref}" class="btn btn-primary btn-sm">Continuar cadastro</a><button class="btn btn-danger-outline btn-sm" data-action="delete-listing" data-id="${p.id}">${icon('trash')}Excluir rascunho</button>`;
  if(p.status==='vendido'){ const ord = STORE.orders.find(o=>o.productId===p.id); return ord? `<a href="#/vendedor/vendas/${ord.id}" class="btn btn-outline btn-sm">Ver pedido</a>` : `<a href="#/produto/${p.id}" class="btn btn-outline btn-sm">Ver anúncio</a>`; }
  return `<a href="#/produto/${p.id}" class="btn btn-outline btn-sm">Ver anúncio</a>`;
}

function viewSellerListings(params){
  const status = (params&&params.get('status')) || 'todos';
  const listings = sellerListings(currentUser().id);
  const tabs = [['todos','Todos'],['ativo','Ativos'],['pausado','Pausados'],['vendido','Vendidos'],['rascunho','Rascunhos']];
  const filtered = status==='todos' ? listings : listings.filter(p=>p.status===status);
  return sellerShell('anuncios', 'Meus anúncios', `
    <div class="tabs">${tabs.map(([k,l])=>{ const cnt = k==='todos'?listings.length:listings.filter(p=>p.status===k).length; return `<a href="#/vendedor/anuncios?status=${k}" class="tab ${status===k?'active':''}">${l}<span class="cnt">${cnt}</span></a>`; }).join('')}</div>
    ${filtered.length ? filtered.map(p=>`
      <div class="row-card">
        <a class="thumb" href="#/produto/${p.id}">${p.photos[0]}</a>
        <div class="info">
          <a href="#/produto/${p.id}" style="text-decoration:none;color:inherit"><div class="title">${p.brand} ${productName(p)}</div></a>
          <div class="sub">${conditionLine(p)} · publicado ${timeAgo(p.createdAt)}</div>
          <div style="margin-top:4px">${pill(p.status)}</div>
        </div>
        <div class="price mono">${money(p.price)}</div>
        <div class="actions">${listingRowActions(p)}</div>
      </div>
    `).join('') : emptyState('tag','Você ainda não possui anúncios.','Cadastre seu primeiro equipamento e comece a vender.', `<a href="#/vendedor/cadastrar" class="btn btn-primary">Cadastrar produto</a>`)}
  `);
}

function viewSellerCreatePick(){
  return sellerShell('cadastrar', 'Cadastrar produto', `
    <div class="card card-pad">
      <h3 style="font-size:17px;margin-bottom:4px">Qual produto você quer vender?</h3>
      <p class="hint" style="margin-bottom:20px">Cada categoria tem um formulário com as perguntas certas para aquele equipamento.</p>
      <div class="radio-cards" style="grid-template-columns:repeat(auto-fit,minmax(160px,1fr))">
        <a href="#/vendedor/cadastrar/taco" class="radio-card" style="text-decoration:none;padding:26px 14px">${icon('club')}<span>Taco</span></a>
        <a href="#/vendedor/cadastrar/bola" class="radio-card" style="text-decoration:none;padding:26px 14px">${icon('ballIcon')}<span>Bola</span></a>
        <a href="#/vendedor/cadastrar/sapato" class="radio-card" style="text-decoration:none;padding:26px 14px">${icon('shoeIcon')}<span>Sapato</span></a>
      </div>
    </div>
  `);
}

function viewSellerSales(){
  const orders = ordersAsSeller(currentUser().id);
  return sellerShell('vendas', 'Vendas', orders.length ? orders.map(o=>orderRow(o,'seller')).join('') : emptyState('box','Você ainda não possui vendas.','Suas vendas aparecerão aqui assim que alguém comprar um produto seu.'));
}

function viewSellerQuestions(){
  const user = currentUser();
  let rows = [];
  Object.keys(STORE.questions).forEach(pid=>{
    const p = productById(pid);
    if(p && p.sellerId===user.id) STORE.questions[pid].forEach(q=>rows.push({...q, productId:pid}));
  });
  rows.sort((a,b)=> (a.answer?1:0)-(b.answer?1:0) || b.date.localeCompare(a.date));
  const content = rows.length ? rows.map(q=>{
    const p = productById(q.productId);
    return `<div class="row-card" style="align-items:flex-start">
      <a class="thumb" href="#/produto/${p.id}">${p.photos[0]}</a>
      <div class="info">
        <a href="#/produto/${p.id}" style="text-decoration:none;color:inherit"><div class="title">${p.brand} ${p.model}</div></a>
        <div class="qa-bubble" style="margin-top:8px;max-width:60ch"><span class="qa-name">${escapeHtml(q.buyer)}</span><br>${escapeHtml(q.text)} <span style="color:var(--color-ink-faint);font-size:11px">· ${fmtDate(q.date)}</span></div>
        ${q.answer ? `<div class="qa-bubble seller" style="margin-top:8px;max-width:60ch"><span class="qa-name">Sua resposta</span><br>${escapeHtml(q.answer)}</div>` : `
        <form data-form="answer-question" data-product-id="${p.id}" data-question-id="${q.id}" style="margin-top:8px;display:flex;gap:8px;max-width:60ch">
          <input class="input" name="answer" placeholder="Escreva sua resposta..." required style="flex:1">
          <button class="btn btn-primary btn-sm" type="submit">Responder</button>
        </form>`}
      </div>
    </div>`;
  }).join('') : emptyState('message','Você não possui perguntas pendentes.','Quando um comprador perguntar sobre um dos seus anúncios, a pergunta aparece aqui.');
  return sellerShell('perguntas', 'Perguntas', content);
}

function offerRow(o){
  const p = productById(o.productId);
  const labelMap = {pendente:'Pendente', aceita:'Aceita', recusada:'Recusada'};
  const isCounter = typeof o.status==='string' && o.status.startsWith('Contraproposta');
  const pillCls = o.status==='aceita'?'pill-active':o.status==='recusada'?'pill-cancelled':'pill-paused';
  return `<div class="row-card" style="align-items:flex-start">
    <a class="thumb" href="#/produto/${p.id}">${p.photos[0]}</a>
    <div class="info">
      <div class="title">${p.brand} ${p.model} <span style="color:var(--color-ink-muted);font-weight:400;font-size:12.5px">— anunciado a ${money(p.price)}</span></div>
      <div class="sub">${escapeHtml(o.buyerName)} ofereceu <b class="mono" style="color:var(--color-ink)">${money(o.amount)}</b> · ${fmtDate(o.date)}</div>
      ${o.message?`<div class="qa-bubble" style="margin-top:8px;max-width:52ch">"${escapeHtml(o.message)}"</div>`:''}
      ${o.status==='pendente' ? `<div class="actions" style="margin-top:10px">
        <button class="btn btn-primary btn-sm" data-action="offer-accept" data-id="${o.id}">Aceitar</button>
        <button class="btn btn-danger-outline btn-sm" data-action="offer-decline" data-id="${o.id}">Recusar</button>
        <button class="btn btn-outline btn-sm" data-action="offer-counter" data-id="${o.id}">Fazer contraproposta</button>
      </div>` : `<div style="margin-top:8px"><span class="pill ${pillCls}">${isCounter?o.status:(labelMap[o.status]||o.status)}</span></div>`}
    </div>
  </div>`;
}
function viewSellerOffers(){
  const user = currentUser();
  const offers = STORE.offers.filter(o=>{ const p=productById(o.productId); return p && p.sellerId===user.id; }).sort((a,b)=> (a.status==='pendente'?0:1)-(b.status==='pendente'?0:1) || b.date.localeCompare(a.date));
  return sellerShell('ofertas', 'Ofertas', offers.length ? offers.map(offerRow).join('') : emptyState('tag','Nenhuma oferta recebida.','Ofertas de compradores em anúncios que aceitam negociação aparecem aqui.'));
}
function viewSellerProfileEdit(){ go('#/perfil'); return ''; }

/* ============================================================
   TRACKING SERVICE — Correios integration abstraction
   ============================================================
   TrackingService is the contract the rest of the app depends on: given a
   tracking code, resolve the shipment's current status. The order model,
   checkout flow and seller/buyer UI below are written against this
   interface only — swapping the carrier, or adding a second one later
   (Melhor Envio, Jadlog...), means writing a new class that implements
   getStatus(); nothing else in the marketplace needs to change.
   ============================================================ */
class TrackingService {
  /**
   * @param {string} trackingCode
   * @param {object} [order] the order this code belongs to (context some
   *   implementations may need, e.g. to know when it was shipped)
   * @returns {Promise<{rawStatus:string, internalStatus:string|null, occurredAt:string, checkedAt:string}>}
   */
  async getStatus(trackingCode, order){ throw new Error('TrackingService.getStatus() não implementado.'); }
}

/*
  Real Correios integration point — intentionally NOT implemented.
  The official Correios tracking API (SRO / SIGEP Web) requires a contract
  number and credentials (usuário/senha or a partner token) that are not
  configured in this environment. When those credentials exist, replace the
  body of getStatus() below with the real HTTP call and feed its response
  through mapCorreiosEventToInternalStatus() — everything upstream (order
  lifecycle, buyer timeline, seller portal) already consumes exactly the
  shape TrackingService.getStatus() returns, so no other code needs to
  change to go live.
*/
class CorreiosTrackingService extends TrackingService {
  async getStatus(trackingCode, order){
    // Example of what a real implementation looks like, left unexecuted:
    //   const res = await fetch('https://api.correios.com.br/srorastro/v1/objetos/'+trackingCode, {
    //     headers: { Authorization: 'Bearer '+CORREIOS_API_TOKEN }
    //   });
    //   const data = await res.json();
    //   const evento = data.objetos[0].eventos[0];
    //   return {
    //     rawStatus: evento.descricao,
    //     internalStatus: mapCorreiosEventToInternalStatus(evento.descricao),
    //     occurredAt: evento.dtHrCriado,
    //     checkedAt: new Date().toISOString(),
    //   };
    throw new Error('Integração real dos Correios não configurada neste ambiente (sem credenciais/contrato). Use MockCorreiosTrackingService para a demonstração.');
  }
}

// Vocabulary Correios actually uses in tracking events, mapped to our
// internal enum. Kept standalone so the real service can reuse it unchanged.
// "Caso o status retornado pelos Correios não tenha correspondência clara,
// manter o último status conhecido" — returning null here is exactly that:
// callers keep the previous internalStatus and just record the raw text.
function mapCorreiosEventToInternalStatus(rawStatus){
  const s = normalizeCityKey(rawStatus);
  if(/objeto entregue/.test(s)) return TRACKING_STATUS.ENTREGUE;
  if(/saiu para entrega/.test(s)) return TRACKING_STATUS.SAIU_PARA_ENTREGA;
  if(/em transito|no transito|encaminhado/.test(s)) return TRACKING_STATUS.EM_TRANSITO;
  if(/objeto postado/.test(s)) return TRACKING_STATUS.ENVIADO;
  if(/tentativa de entrega|destinatario ausente|endereco incorreto|nao entregue|entrega nao efetuada/.test(s)) return TRACKING_STATUS.PROBLEMA_NA_ENTREGA;
  return null;
}

// The realistic Correios event text used by the mock, reused by the seller's
// "simular" shortcuts so forced statuses read the same as polled ones.
const MOCK_EVENT_TEXT = {
  ENVIADO: 'Objeto postado',
  EM_TRANSITO: 'Objeto em trânsito - por favor aguarde',
  SAIU_PARA_ENTREGA: 'Objeto saiu para entrega ao destinatário',
  ENTREGUE: 'Objeto entregue ao destinatário',
};
// How long (ms) after shippedAt each leg of the mock journey is reached.
// Deliberately short so a demo session can watch a shipment "arrive" live —
// via the periodic poll below — without waiting real days.
const MOCK_JOURNEY = [
  {afterMs: 0, status: TRACKING_STATUS.ENVIADO},
  {afterMs: 15000, status: TRACKING_STATUS.EM_TRANSITO},
  {afterMs: 35000, status: TRACKING_STATUS.SAIU_PARA_ENTREGA},
  {afterMs: 55000, status: TRACKING_STATUS.ENTREGUE},
];

/*
  Simulated Correios service. No network dependency: given an order's
  shippedAt, it derives the status a real query would plausibly return from
  how much time has elapsed — so both the periodic poll and a manual refresh
  are genuinely "asking the carrier" rather than the UI assuming progress.
  The order's _forceProblem flag (set by the seller's demo controls) is the
  one exception, since "problema na entrega" isn't something elapsed time
  can predict.
*/
class MockCorreiosTrackingService extends TrackingService {
  async getStatus(trackingCode, order){
    const checkedAt = new Date().toISOString();
    if(!order || !order.shippedAt){
      return {rawStatus:'Código não encontrado nos Correios', internalStatus:null, occurredAt:checkedAt, checkedAt};
    }
    if(order._forceProblem){
      return {rawStatus:'Tentativa de entrega não efetuada - destinatário ausente', internalStatus:TRACKING_STATUS.PROBLEMA_NA_ENTREGA, occurredAt:checkedAt, checkedAt};
    }
    const elapsedMs = Date.now() - new Date(order.shippedAt).getTime();
    let leg = MOCK_JOURNEY[0];
    for(const l of MOCK_JOURNEY){ if(elapsedMs>=l.afterMs) leg = l; }
    return {rawStatus: MOCK_EVENT_TEXT[leg.status], internalStatus: leg.status, occurredAt: checkedAt, checkedAt};
  }
}

// Single instance the rest of the app talks to. Swap for
// `new CorreiosTrackingService()` once real credentials are configured —
// every caller goes through this one line.
const trackingService = new MockCorreiosTrackingService();

/* ---------- order lifecycle helpers ---------- */
function normalizeCityKey(s){ return String(s==null?'':s).trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,''); }
function sameCity(cityA, stateA, cityB, stateB){
  return normalizeCityKey(cityA)===normalizeCityKey(cityB) && normalizeCityKey(stateA)===normalizeCityKey(stateB);
}
function orderAddressFull(o){ return `${o.addressStreet} · ${o.addressCity}, ${o.addressState}`; }

function markOrderDelivered(order, occurredAt){
  order.deliveredAt = occurredAt || new Date().toISOString();
  order.orderStatus = 'protecao';
  order.protectionDeadline = new Date(new Date(order.deliveredAt).getTime()+PROTECTION_WINDOW_MS).toISOString();
}
function applyTrackingStatusToOrder(order, internalStatus, occurredAt){
  if(internalStatus===TRACKING_STATUS.ENVIADO){ if(order.orderStatus==='aguardando_envio') order.orderStatus='enviado'; }
  else if(internalStatus===TRACKING_STATUS.EM_TRANSITO){ order.orderStatus='em_transito'; }
  else if(internalStatus===TRACKING_STATUS.SAIU_PARA_ENTREGA){ order.orderStatus='saiu_para_entrega'; }
  else if(internalStatus===TRACKING_STATUS.ENTREGUE){ markOrderDelivered(order, occurredAt); }
  else if(internalStatus===TRACKING_STATUS.PROBLEMA_NA_ENTREGA){ order.orderStatus='problema_entrega'; }
}
// The single place that ever advances a Correios order's status. Always
// goes through trackingService — never assumes ENTREGUE just because a
// tracking code exists (per spec: "não assumir que foi entregue apenas
// porque o vendedor informou o tracking"). Returns whether anything changed.
async function pollTrackingForOrder(order){
  if(!order || order.deliveryMethod!=='correios' || !order.trackingCode) return false;
  if(order.trackingStatus===TRACKING_STATUS.ENTREGUE) return false;
  let result;
  try{
    result = await trackingService.getStatus(order.trackingCode, order);
  }catch(err){
    order.trackingError = err.message;
    saveState();
    return true;
  }
  order.trackingError = null;
  order.lastCheckedAt = result.checkedAt;
  let changed = false;
  if(result.rawStatus && result.rawStatus!==order.trackingRaw){ order.trackingRaw = result.rawStatus; changed = true; }
  if(result.internalStatus && result.internalStatus!==order.trackingStatus){
    order.trackingStatus = result.internalStatus;
    order.trackingHistory = order.trackingHistory || [];
    order.trackingHistory.push({status:result.internalStatus, rawStatus:result.rawStatus, at:result.occurredAt});
    applyTrackingStatusToOrder(order, result.internalStatus, result.occurredAt);
    changed = true;
  }
  saveState();
  return changed;
}
// Real-time fallback for the 48h auto-release (in case protectionDeadline is
// ever actually reached live); the seller/buyer "simular" button covers the
// case — the normal case in a short demo session — where nobody waits 48h.
function checkAutoRelease(order){
  if(order && order.orderStatus==='protecao' && order.protectionDeadline && Date.now()>=new Date(order.protectionDeadline).getTime()){
    order.orderStatus = 'concluido';
    order.paymentReleasedAt = new Date().toISOString();
    order.paymentReleaseReason = 'liberacao_automatica';
    saveState();
  }
}
function checkAllAutoReleases(){ (STORE.orders||[]).forEach(checkAutoRelease); }

/* ---------- periodic tracking poll (runs only while an in-flight
   Correios order's detail page is open) ---------- */
let _trackingPollTimer = null, _trackingPollOrderId = null;
function stopTrackingPoll(){ if(_trackingPollTimer){ clearInterval(_trackingPollTimer); _trackingPollTimer=null; _trackingPollOrderId=null; } }
function startTrackingPollFor(orderId){
  _trackingPollOrderId = orderId;
  _trackingPollTimer = setInterval(()=>{
    const o = STORE.orders.find(x=>x.id===orderId);
    if(!o){ stopTrackingPoll(); return; }
    pollTrackingForOrder(o).then(changed=>{
      if(changed){ checkAutoRelease(o); render(); }
    });
  }, 6000);
}
function maybeStartTrackingPoll(segments){
  let orderId = null;
  if(segments[0]==='compras' && segments[1]) orderId = segments[1];
  if(segments[0]==='vendedor' && segments[1]==='vendas' && segments[2]) orderId = segments[2];
  if(!orderId) return;
  const o = STORE.orders.find(x=>x.id===orderId);
  if(!o || o.deliveryMethod!=='correios' || !o.trackingCode || o.trackingStatus===TRACKING_STATUS.ENTREGUE) return;
  startTrackingPollFor(orderId);
}

/* ============================================================
   VIEW: CHECKOUT
   ============================================================ */
const FREIGHT_OPTIONS = {
  padrao: {label:'Padrão (5 a 8 dias úteis)', price:32},
  expresso: {label:'Expresso (2 a 3 dias úteis)', price:58},
  retirada: {label:'Retirada combinada com o vendedor', price:0},
};
function checkoutStepsIndicator(current){
  return wizardStepsIndicator(['Resumo','Endereço','Frete','Pagamento'], Math.min(current,4));
}
function viewCheckout(productId, params){
  const p = productById(productId);
  if(!p || p.status!=='ativo') return viewNotFound();
  if(p.sellerId===STORE.currentUserId) return viewNotFound();
  const step = Math.min(4, Math.max(1, Number((params&&params.get('step'))||1)));
  if(CHECKOUT_PRODUCT_ID!==productId){
    CHECKOUT_PRODUCT_ID = productId;
    const user = currentUser();
    CHECKOUT_DATA = { address:{name:user.name, street:'', city:user.city, state:user.state, zip:''}, freight:'padrao', payment:'pix', card:{number:'',name:'',exp:'',cvv:''} };
  }
  const freight = FREIGHT_OPTIONS[CHECKOUT_DATA.freight].price;
  const total = p.price + (step>=3? freight : 0);

  let stepHtml = '';
  if(step===1){
    stepHtml = `<h3 style="font-size:16px;margin-bottom:16px">Resumo da compra</h3>
      <div class="row-card" style="margin-bottom:0">
        <div class="thumb">${p.photos[0]}</div>
        <div class="info"><div class="title">${p.brand} ${productName(p)}</div><div class="sub">${conditionLine(p)} · Vendedor: ${escapeHtml(sellerOrPlaceholder(p.sellerId).name)}</div></div>
        <div class="price mono">${money(p.price)}</div>
      </div>
      <div style="margin-top:18px" class="summary-line"><span>Produto</span><span class="mono">${money(p.price)}</span></div>
      <div class="summary-line"><span>Frete</span><span class="mono" style="color:var(--color-ink-faint)">calculado na próxima etapa</span></div>`;
  } else if(step===2){
    const a = CHECKOUT_DATA.address;
    stepHtml = `<h3 style="font-size:16px;margin-bottom:16px">Endereço de entrega</h3>
      <div class="field"><label>Nome completo</label><input class="input" name="fullName" value="${escapeHtml(a.name)}" autocomplete="name" required></div>
      <div class="field"><label>Rua e número</label><input class="input" name="street" value="${escapeHtml(a.street)}" placeholder="Rua, número, complemento" autocomplete="street-address" required></div>
      <div class="field-row">
        <div class="field"><label>Cidade</label><input class="input" name="city" value="${escapeHtml(a.city)}" autocomplete="address-level2" required></div>
        <div class="field"><label>Estado</label><select class="input" name="state" autocomplete="address-level1">${BR_STATES.map(s=>`<option value="${s}" ${s===a.state?'selected':''}>${s}</option>`).join('')}</select></div>
      </div>
      <div class="field" style="max-width:180px"><label>CEP</label><input class="input" name="zip" value="${escapeHtml(a.zip)}" placeholder="00000-000" inputmode="numeric" autocomplete="postal-code" pattern="\\d{5}-?\\d{3}" maxlength="9" title="CEP com 8 números, ex.: 90000-000" required></div>`;
  } else if(step===3){
    stepHtml = `<h3 style="font-size:16px;margin-bottom:16px">Frete</h3>
      ${Object.entries(FREIGHT_OPTIONS).map(([k,f])=>`<label class="pay-option ${CHECKOUT_DATA.freight===k?'active':''}">
        <input type="radio" name="freight" value="${k}" ${CHECKOUT_DATA.freight===k?'checked':''} style="width:16px;height:16px">
        <div style="flex:1"><div style="font-weight:700;font-size:13.5px">${f.label}</div></div>
        <div class="mono" style="font-weight:700">${f.price? money(f.price):'Grátis'}</div>
      </label>`).join('')}`;
  } else {
    stepHtml = `<h3 style="font-size:16px;margin-bottom:16px">Pagamento</h3>
      <label class="pay-option">
        <input type="radio" name="payment" value="cartao" ${CHECKOUT_DATA.payment==='cartao'?'checked':''} style="width:16px;height:16px">${icon('card')}<div style="flex:1;font-weight:700;font-size:13.5px">Cartão de crédito</div>
      </label>
      <label class="pay-option">
        <input type="radio" name="payment" value="pix" ${CHECKOUT_DATA.payment==='pix'?'checked':''} style="width:16px;height:16px">${icon('pix')}<div style="flex:1;font-weight:700;font-size:13.5px">PIX</div>
      </label>
      <div class="payment-fields" data-for="cartao" style="margin-top:16px">${paymentDetailFields('cartao', CHECKOUT_DATA.card)}</div>
      <div class="payment-fields" data-for="pix" style="margin-top:16px">${paymentDetailFields('pix', CHECKOUT_DATA.card)}</div>`;
  }

  const blocked = checkoutBlockedForUser(STORE.currentUserId);
  const blockedNotice = blocked ? `<div class="card card-pad" data-checkout-blocked style="background:var(--color-surface-alt);border:none;margin-bottom:16px;font-size:13.5px">
      <b>Pagamento online em breve.</b> Ainda não é possível concluir compras pelo site. Você pode revisar o pedido, mas nenhum pedido será criado e nada será cobrado.
    </div>` : '';
  return section(`
    <div class="wrap page-head"><h1>Finalizar compra</h1></div>
    <div class="wrap section-tight">
      <div class="checkout-layout">
        <div class="card card-pad">
          ${blockedNotice}
          ${checkoutStepsIndicator(step)}
          <form data-form="checkout-step" data-step="${step}" data-product-id="${p.id}">
            ${stepHtml}
            <div class="wizard-actions">
              ${step>1?`<button type="submit" class="btn btn-outline" name="dir" value="back">${icon('chevronLeft')}Voltar</button>`:'<a href="#/produto/'+p.id+'" class="btn btn-outline">'+icon('chevronLeft')+'Cancelar</a>'}
              <button type="submit" class="btn btn-primary" name="dir" value="next">${step<4?'Continuar':(blocked?'Pagamento indisponível':'Confirmar e pagar')}${icon('chevronRight')}</button>
            </div>
          </form>
        </div>
        <div class="card card-pad" style="position:sticky;top:84px">
          <h4 style="font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--color-ink-muted);margin-bottom:12px">Resumo do pedido</h4>
          <div style="display:flex;gap:10px;margin-bottom:8px">
            <div style="width:56px;height:56px;border-radius:8px;overflow:hidden;flex:none">${p.photos[0]}</div>
            <div style="font-size:13px"><b>${p.brand} ${p.model}</b><br><span style="color:var(--color-ink-muted)">${conditionLine(p)}</span></div>
          </div>
          <div class="summary-line"><span>Produto</span><span class="mono">${money(p.price)}</span></div>
          <div class="summary-line"><span>Frete</span><span class="mono">${step>=3?(freight?money(freight):'Grátis'):'—'}</span></div>
          <div class="summary-line total"><span>Total</span><span class="mono">${money(total)}</span></div>
        </div>
      </div>
    </div>
  `);
}
function paymentDetailFields(method, card){
  if(method==='pix'){
    return `<div class="card card-pad" style="background:var(--color-surface-alt);border:none;text-align:center">
      <div style="width:120px;height:120px;margin:0 auto 12px;border-radius:10px;background:repeating-conic-gradient(var(--color-ink) 0% 25%, transparent 0% 50%) 0 0/16px 16px"></div>
      <p style="font-size:12.5px;color:var(--color-ink-muted)">Escaneie o QR Code com o app do seu banco ou copie a chave Pix abaixo (simulado neste protótipo).</p>
      <div class="input mono" style="margin-top:10px;font-size:12px;user-select:all">00020126580014BR.GOV.BCB.PIX0136gimmegolfshop-demo-5c3f</div>
    </div>`;
  }
  /* Dados de cartão nunca são pré-preenchidos do CHECKOUT_DATA.
     O gateway real vai tokenizar esses campos via SDK próprio (jamais passam pelo servidor). */
  return `<div class="field"><label>Número do cartão</label><input class="input" name="cardNumber" value="" placeholder="0000 0000 0000 0000" autocomplete="cc-number" inputmode="numeric"></div>
    <div class="field"><label>Nome impresso no cartão</label><input class="input" name="cardName" value="" placeholder="Como está no cartão" autocomplete="cc-name"></div>
    <div class="field-row">
      <div class="field"><label>Validade</label><input class="input" name="cardExp" value="" placeholder="MM/AA" autocomplete="cc-exp" inputmode="numeric"></div>
      <div class="field"><label>CVV</label><input class="input" name="cardCvv" value="" placeholder="000" autocomplete="cc-csc" inputmode="numeric"></div>
    </div>`;
}
/* Pagamento online ainda não existe (o Pix é simulado). Enquanto for assim,
   conta real não conclui compra: nenhum pedido é criado e nada é cobrado.
   Quando o gateway estiver pronto, o checkout de conta real deve chamar a Edge
   Function create-order (reserva + cobrança) e o pedido nasce no webhook. */
const ONLINE_PAYMENTS_ENABLED = false;
function checkoutBlockedForUser(userId){
  return !ONLINE_PAYMENTS_ENABLED && isRealUser(userId);
}
const CHECKOUT_UNAVAILABLE_MSG = 'O pagamento online ainda não está disponível. Nenhum pedido foi criado e nada foi cobrado.';
function createOrderFromCheckout(p){
  const user = currentUser();
  if(checkoutBlockedForUser(user.id)) return null;
  const seller = sellerById(p.sellerId);
  const freight = FREIGHT_OPTIONS[CHECKOUT_DATA.freight].price;
  const addr = CHECKOUT_DATA.address;
  const eligibleLocal = sameCity(addr.city, addr.state, seller.city, seller.state);
  const order = {
    id: 'PED-'+Math.floor(10000+Math.random()*89999),
    productId: p.id, buyerId: user.id, sellerId: p.sellerId,
    price: p.price, freight, feeRate: STORE.settings ? STORE.settings.feeRate : 0.10,
    date: new Date().toISOString().slice(0,10),
    addressStreet: addr.street, addressCity: addr.city, addressState: addr.state, addressZip: addr.zip,
    payment: CHECKOUT_DATA.payment==='pix' ? 'PIX' : 'Cartão de crédito',
    // Same city → seller decides between Correios and a local/retirada
    // handoff; different cities → Correios is the only option (per spec).
    deliveryMethod: eligibleLocal ? null : 'correios',
    localEligible: eligibleLocal, localType: null,
    trackingCode: null, trackingStatus: null, trackingRaw: null, trackingHistory: [],
    shippedAt: null, deliveredAt: null, lastCheckedAt: null,
    protectionDeadline: null, paymentReleasedAt: null, paymentReleaseReason: null,
    orderStatus: 'aguardando_envio',
  };
  STORE.orders.push(order);
  const idx = STORE.products.findIndex(x=>x.id===p.id);
  if(idx>=0) STORE.products[idx].status = 'vendido';
  saveState();
  // Nunca grava no Supabase: pedido de verdade só nasce no servidor, depois do
  // pagamento confirmado (migração 006 + supabase/functions/_shared/orders.ts).
  CHECKOUT_PRODUCT_ID = null; CHECKOUT_DATA = null;
  return order;
}

/* ============================================================
   VIEW: ORDER DETAIL / MINHAS COMPRAS
   ============================================================ */
function trackerHtml(order){
  const idx = TIMELINE_INDEX[order.orderStatus] ?? 1;
  return `<div class="tracker">${TIMELINE_STEPS.map((s,i)=>{
    const cls = i<idx?'done':i===idx?'current':'';
    return `<div class="tracker-step ${cls}"><span class="dot"></span><span class="lbl">${s.label}</span></div>`;
  }).join('')}</div>`;
}
function viewOrderDetail(orderId, role, params){
  const o = STORE.orders.find(x=>x.id===orderId);
  if(!o) return viewNotFound();
  if(role==='buyer' && o.buyerId!==STORE.currentUserId) return viewNotFound();
  if(role==='seller' && o.sellerId!==STORE.currentUserId) return viewNotFound();
  checkAutoRelease(o);
  const p = productById(o.productId);
  const buyer = sellerById(o.buyerId), seller = sellerById(o.sellerId);
  const success = params && params.get && params.get('success')==='1';
  const total = o.price + o.freight;
  const deliveryLabel = o.deliveryMethod==='correios' ? 'Correios'
    : o.deliveryMethod==='local' ? (o.localType==='retirada'?'Retirada presencial':'Entrega local combinada')
    : 'A combinar com o vendedor';
  const inner = `
    ${success? `<div class="card card-pad" style="background:var(--color-success-soft);border:none;margin-bottom:22px;display:flex;gap:12px;align-items:center">
      <span style="color:var(--color-success)">${icon('checkCircle')}</span>
      <div><div style="font-weight:700">Compra realizada!</div><div style="font-size:12.5px;color:var(--color-ink-muted)">Pedido ${o.id} confirmado. Acompanhe o status abaixo.</div></div>
    </div>` : ''}
    <div class="card card-pad">
      <div style="display:flex;gap:14px;flex-wrap:wrap;justify-content:space-between">
        <div style="display:flex;gap:12px">
          <div style="width:64px;height:64px;border-radius:10px;overflow:hidden;flex:none">${p?p.photos[0]:''}</div>
          <div>
            <div style="font-weight:700;font-size:15px">${p? p.brand+' '+p.model : 'Produto removido'}</div>
            <div style="font-size:12.5px;color:var(--color-ink-muted);margin-top:2px">Pedido ${o.id} · ${fmtDate(o.date)}</div>
          </div>
        </div>
        <div style="text-align:right"><div class="mono" style="font-size:20px;font-weight:600">${money(total)}</div><div style="font-size:11.5px;color:var(--color-ink-muted)">${o.payment}</div></div>
      </div>
      ${o.orderStatus==='em_disputa' ? '' : trackerHtml(o)}
    </div>
    ${deliveryPanelHtml(o, role)}
    <div class="card card-pad" style="margin-top:14px">
      <div class="spec-row" style="padding-left:0;padding-right:0"><span class="spec-label">Produto</span><span class="spec-value">${money(o.price)}</span></div>
      <div class="spec-row" style="padding-left:0;padding-right:0"><span class="spec-label">Frete</span><span class="spec-value">${o.freight?money(o.freight):'Grátis'}</span></div>
      <div class="spec-row" style="padding-left:0;padding-right:0"><span class="spec-label">Total</span><span class="spec-value">${money(total)}</span></div>
      <div class="spec-row" style="padding-left:0;padding-right:0"><span class="spec-label">${role==='seller'?'Comprador':'Vendedor'}</span><span class="spec-value">${role==='seller'?buyer.name:seller.name}</span></div>
      <div class="spec-row" style="padding-left:0;padding-right:0"><span class="spec-label">Entrega</span><span class="spec-value">${deliveryLabel}</span></div>
      <div class="spec-row" style="padding-left:0;padding-right:0"><span class="spec-label">Endereço de entrega</span><span class="spec-value" style="text-align:right;max-width:60%">${escapeHtml(orderAddressFull(o))}</span></div>
    </div>
  `;
  if(role==='seller') return sellerShell('vendas', 'Detalhe da venda', inner);
  return section(`
    <div class="wrap page-head">${breadcrumb([{href:'#/',label:'Home'},{href:'#/compras',label:'Minhas compras'},{label:o.id}])}<h1>Pedido ${o.id}</h1></div>
    <div class="wrap section-tight" style="max-width:640px">${inner}</div>
  `);
}

/* ---------- delivery / tracking panel (seller shipping controls,
   buyer protection actions, Correios status display) ---------- */
function deliveryPanelHtml(o, role){
  const isSeller = role==='seller';

  if(o.orderStatus==='em_disputa'){
    return `<div class="card card-pad" style="margin-top:14px;background:var(--color-danger-soft);border:none">
      <div style="font-weight:700;color:var(--color-danger)">Pedido em disputa</div>
      <p style="font-size:12.5px;color:var(--color-ink-muted);margin-top:4px">${isSeller
        ? 'O comprador relatou um problema com este pedido. O pagamento permanece bloqueado até a resolução (fluxo de disputa fora do escopo deste protótipo).'
        : 'Você relatou um problema com este pedido. O pagamento do vendedor permanece bloqueado até a resolução (fluxo de disputa fora do escopo deste protótipo).'}</p>
    </div>`;
  }

  if(o.orderStatus==='concluido'){
    const reasonText = o.paymentReleaseReason==='confirmado_comprador' ? 'O comprador confirmou o recebimento.' : 'Liberado automaticamente após 48h sem contestação do comprador.';
    return `<div class="card card-pad" style="margin-top:14px;background:var(--color-success-soft);border:none">
      <div style="font-weight:700;color:var(--color-success)">${isSeller? 'Venda concluída, pagamento liberado.' : 'Compra concluída.'}</div>
      <p style="font-size:12.5px;color:var(--color-ink-muted);margin-top:4px">${reasonText}${o.paymentReleasedAt? ' · '+fmtDate(o.paymentReleasedAt) : ''}</p>
    </div>`;
  }

  if(o.orderStatus==='protecao'){
    const msLeft = o.protectionDeadline ? new Date(o.protectionDeadline).getTime()-Date.now() : 0;
    const hoursLeft = Math.max(0, Math.ceil(msLeft/3600000));
    if(isSeller){
      return `<div class="card card-pad" style="margin-top:14px;background:var(--color-success-soft);border:none">
        <div style="font-weight:700;color:var(--color-success)">Produto entregue ao comprador.</div>
        <p style="font-size:12.5px;color:var(--color-ink-muted);margin-top:4px">Entregue em ${fmtDate(o.deliveredAt)}. O comprador tem até ${hoursLeft}h para confirmar o recebimento antes da liberação automática do pagamento.</p>
      </div>`;
    }
    return `<div class="card card-pad" style="margin-top:14px;background:var(--color-success-soft);border:none">
      <div style="font-weight:700;color:var(--color-success)">Seu produto foi entregue.</div>
      <p style="font-size:12.5px;color:var(--color-ink-muted);margin:4px 0 14px">Você tem até 48h após a entrega para confirmar o recebimento. Restam aproximadamente ${hoursLeft}h.</p>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <button class="btn btn-primary btn-sm" data-action="confirm-received" data-id="${o.id}">${icon('checkCircle')}Recebi e está tudo certo</button>
        <button class="btn btn-outline btn-sm" data-action="report-delivery-problem" data-id="${o.id}">Tenho um problema</button>
      </div>
      <div style="margin-top:14px;padding-top:12px;border-top:1px dashed var(--color-border)">
        <p class="hint" style="margin-bottom:8px">[Demo] Se nenhuma ação for tomada, o protótipo libera o pagamento automaticamente 48h após a entrega:</p>
        <button class="btn btn-outline btn-sm" data-action="simulate-auto-release" data-id="${o.id}">Simular passagem das 48h</button>
      </div>
    </div>`;
  }

  if(o.orderStatus==='problema_entrega'){
    return `<div class="card card-pad" style="margin-top:14px;background:var(--color-danger-soft);border:none">
      <div style="font-weight:700;color:var(--color-danger)">Problema na entrega</div>
      <p style="font-size:12.5px;color:var(--color-ink-muted);margin-top:4px">Os Correios reportaram uma tentativa de entrega não efetuada.${o.trackingRaw? ' "'+escapeHtml(o.trackingRaw)+'"' : ''}</p>
    </div>${correiosTrackingPanelHtml(o, isSeller)}`;
  }

  if(o.orderStatus==='aguardando_envio'){
    if(!isSeller){
      return `<div class="card card-pad" style="margin-top:14px;background:var(--color-accent-soft);border:none">
        <div style="font-weight:700;color:var(--color-accent-ink)">Aguardando envio</div>
        <p style="font-size:12.5px;color:var(--color-ink-muted);margin-top:4px">O vendedor ainda não despachou este pedido.</p>
      </div>`;
    }
    if(o.deliveryMethod===null){
      return `<div class="card card-pad" style="margin-top:14px">
        <div style="font-weight:700">Envie o produto ao comprador.</div>
        <p class="hint" style="margin-top:4px">Comprador e vendedor estão na mesma cidade. Escolha como este pedido será entregue.</p>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:14px">
          <button class="btn btn-outline btn-sm" data-action="choose-local-delivery" data-id="${o.id}" data-kind="entrega">${icon('mapPin')}Entrega local</button>
          <button class="btn btn-outline btn-sm" data-action="choose-local-delivery" data-id="${o.id}" data-kind="retirada">${icon('box')}Retirada presencial</button>
          <button class="btn btn-outline btn-sm" data-action="choose-correios-delivery" data-id="${o.id}">${icon('truck')}Enviar pelos Correios</button>
        </div>
      </div>`;
    }
    if(o.deliveryMethod==='local'){
      return `<div class="card card-pad" style="margin-top:14px">
        <div style="font-weight:700">Envie o produto ao comprador.</div>
        <p class="hint" style="margin-top:4px">Combinado: ${o.localType==='retirada'?'retirada presencial':'entrega local'}. Confirme manualmente assim que o produto for entregue ao comprador.</p>
        <button class="btn btn-primary btn-sm" style="margin-top:12px" data-action="confirm-local-delivery" data-id="${o.id}">${icon('checkCircle')}Confirmar entrega</button>
      </div>`;
    }
    return `<div class="card card-pad" style="margin-top:14px">
      <div style="font-weight:700">Envie o produto ao comprador.</div>
      <p class="hint" style="margin-top:4px">Depois de postar nos Correios, informe o código de rastreamento.</p>
      <form data-form="add-tracking" data-order-id="${o.id}" style="margin-top:14px;max-width:340px">
        <div class="field"><label>Código de rastreamento dos Correios</label><input class="input mono" name="trackingCode" placeholder="AA123456789BR" required></div>
        <button class="btn btn-primary btn-sm" type="submit">Adicionar rastreamento</button>
      </form>
    </div>`;
  }

  // enviado / em_transito / saiu_para_entrega — Correios shipment in flight
  return correiosTrackingPanelHtml(o, isSeller);
}

function correiosTrackingPanelHtml(o, isSeller){
  if(o.deliveryMethod!=='correios' || !o.trackingCode) return '';
  const label = TRACKING_STATUS_LABEL[o.trackingStatus] || o.trackingStatus || '—';
  return `<div class="card card-pad" style="margin-top:14px">
    ${isSeller? `<div style="font-weight:700;margin-bottom:8px">Produto enviado</div>` : ''}
    <div class="spec-row" style="padding-left:0;padding-right:0"><span class="spec-label">Código</span><span class="spec-value mono">${escapeHtml(o.trackingCode)}</span></div>
    <div class="spec-row" style="padding-left:0;padding-right:0"><span class="spec-label">Status</span><span class="spec-value">${label}</span></div>
    ${o.trackingRaw? `<div class="spec-row" style="padding-left:0;padding-right:0"><span class="spec-label">Último evento</span><span class="spec-value" style="text-align:right;max-width:60%">${escapeHtml(o.trackingRaw)}</span></div>` : ''}
    <div class="spec-row" style="padding-left:0;padding-right:0"><span class="spec-label">Última consulta</span><span class="spec-value">${o.lastCheckedAt? timeAgo(o.lastCheckedAt) : '—'}</span></div>
    <button class="btn btn-outline btn-sm" style="margin-top:12px" data-action="poll-tracking-now" data-id="${o.id}">${icon('clock')}Atualizar status agora</button>
    ${isSeller? `<div style="margin-top:16px;padding-top:14px;border-top:1px dashed var(--color-border)">
      <p class="hint" style="margin-bottom:8px">[Demo] Simular resposta dos Correios:</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn btn-outline btn-sm" data-action="sim-tracking-status" data-id="${o.id}" data-status="EM_TRANSITO">Em trânsito</button>
        <button class="btn btn-outline btn-sm" data-action="sim-tracking-status" data-id="${o.id}" data-status="SAIU_PARA_ENTREGA">Saiu para entrega</button>
        <button class="btn btn-outline btn-sm" data-action="sim-tracking-status" data-id="${o.id}" data-status="ENTREGUE">Entregue</button>
        <button class="btn btn-danger-outline btn-sm" data-action="sim-tracking-problem" data-id="${o.id}">Problema na entrega</button>
      </div>
    </div>` : ''}
  </div>`;
}
function viewMyPurchases(){
  const orders = ordersAsBuyer(currentUser().id);
  return section(`
    <div class="wrap page-head"><h1>Minhas compras</h1></div>
    <div class="wrap section-tight" style="max-width:760px">
      ${orders.length ? orders.map(o=>orderRow(o,'buyer')).join('') : emptyState('box','Você ainda não realizou nenhuma compra.','Quando você comprar um equipamento, o pedido aparece aqui com o status de entrega.', `<a href="#/busca" class="btn btn-primary">Explorar produtos</a>`)}
    </div>
  `);
}

/* ============================================================
   MODALS: OFFER / COUNTER-OFFER
   ============================================================ */
function myPendingOffer(productId){
  if(!STORE.currentUserId) return null;
  return STORE.offers.find(o=>o.productId===productId && o.buyerId===STORE.currentUserId && o.status==='pendente') || null;
}
function openOfferModal(productId){
  const p = productById(productId);
  if(!p) return;
  if(myPendingOffer(productId)){ toast('Você já tem uma oferta aguardando resposta neste anúncio.'); return; }
  openModal(`
    <h3>Fazer uma oferta</h3>
    <p style="font-size:12.5px;color:var(--color-ink-muted);margin-bottom:16px">Preço anunciado: <b class="mono">${money(p.price)}</b> · ${escapeHtml(p.brand)} ${escapeHtml(p.model)}</p>
    <form data-form="offer-amount" data-product-id="${p.id}">
      <div class="field"><label>Qual valor você gostaria de oferecer?</label><input class="input" type="number" name="amount" min="1" max="${Math.max(1, p.price-0.01).toFixed(2)}" step="0.01" placeholder="R$" required><span class="hint">A oferta precisa ser menor que o preço anunciado.</span></div>
      <div class="field"><label>Mensagem (opcional)</label><textarea class="input" name="message" placeholder="Ex: Fecho na hora se aceitar..."></textarea></div>
      <button class="btn btn-primary btn-block" type="submit">Enviar oferta</button>
    </form>
  `);
}
function openCounterOfferModal(offerId){
  const o = STORE.offers.find(x=>x.id===offerId);
  if(!o) return;
  const p = productById(o.productId);
  openModal(`
    <h3>Fazer contraproposta</h3>
    <p style="font-size:12.5px;color:var(--color-ink-muted);margin-bottom:16px">${escapeHtml(o.buyerName)} ofereceu <b class="mono">${money(o.amount)}</b> por ${escapeHtml(p.brand)} ${escapeHtml(p.model)}</p>
    <form data-form="counter-offer" data-offer-id="${o.id}">
      <div class="field"><label>Seu valor de contraproposta</label><input class="input" type="number" min="1" step="0.01" name="amount" placeholder="R$" required></div>
      <button class="btn btn-primary btn-block" type="submit">Enviar contraproposta</button>
    </form>
  `);
}

/* ============================================================
   FORM HANDLERS
   ============================================================ */
function slugify(s){ return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/(^-|-$)/g,''); }
function doLogin(userId, next){ STORE.currentUserId = userId; saveState(); go('#'+(next||'/')); }
/* Safe named-field access: HTMLFormElement's named-property getter is not
   implemented consistently everywhere, so read fields via .elements instead. */
function fv(form, name){ const el = form.elements.namedItem(name); if(!el) return ''; return 'value' in el ? (el.value||'') : ''; }

const FORM_HANDLERS = {
  'topsearch'(form){ const q=fv(form,'q').trim(); go('#/busca'+(q?('?q='+encodeURIComponent(q)):'')); },
  'listsearch'(form){ const {params}=parseHash(); const p=new URLSearchParams(params.toString()); const q=fv(form,'q').trim(); if(q) p.set('q',q); else p.delete('q'); go('#/busca?'+p.toString()); },
  'price-range'(form){ const {params}=parseHash(); const p=new URLSearchParams(params.toString()); const min=fv(form,'priceMin'), max=fv(form,'priceMax'); if(min) p.set('priceMin',min); else p.delete('priceMin'); if(max) p.set('priceMax',max); else p.delete('priceMax'); go('#/busca?'+p.toString()); },
  async 'login'(form){
    const email=fv(form,'email').trim(), password=fv(form,'password').trim();
    const rawNext=form.dataset.next||'/';
    // Rejeitar redirecionamentos para fora do site (open redirect)
    const next = /^[/#]/.test(rawNext) && !rawNext.startsWith('//') ? rawNext : '/';
    if(!email||!password){ toast('Preencha e-mail e senha.'); return; }
    const btn=form.querySelector('button[type=submit]');
    if(btn){ btn.disabled=true; btn.textContent='Entrando…'; }
    const {data, error}=await sb.auth.signInWithPassword({email, password});
    if(btn){ btn.disabled=false; btn.textContent='Entrar'; }
    if(error){ toast('E-mail ou senha incorretos.'); return; }
    // Conta sem perfil (ex.: cadastro que esperava confirmar o e-mail): cria o perfil agora.
    let ok = await loadSupabaseUser(data.user);
    if(!ok && await ensureGoogleProfile(data.user)) ok = await loadSupabaseUser(data.user);
    if(!ok || !currentUser()){
      toast('Não conseguimos carregar o seu perfil. Tente entrar de novo em instantes.');
      await sb.auth.signOut();
      return;
    }
    await Promise.all([loadUserOrders(), loadUserOffers(), loadUserFavorites(), loadSupabaseQuestions()]);
    toast('Bem-vindo de volta, '+currentUser().name.split(' ')[0]+'!');
    go('#'+next);
  },
  async 'signup'(form){
    const name=fv(form,'fullName').trim(), email=fv(form,'email').trim(), password=fv(form,'password').trim();
    const city=fv(form,'city').trim(), state=fv(form,'state');
    if(!name||!email||!password||!city||!state){ toast('Preencha todos os campos obrigatórios.'); return; }
    const btn=form.querySelector('button[type=submit]');
    if(btn){ btn.disabled=true; btn.textContent='Criando conta…'; }
    // Nome e cidade vão junto: se o perfil não puder ser criado agora (e-mail a
    // confirmar), o primeiro login cria com esses dados.
    const {data, error}=await sb.auth.signUp({email, password, options:{data:{full_name:name, city, state}}});
    if(btn){ btn.disabled=false; btn.textContent='Criar conta'; }
    if(error){ toast('Erro: '+error.message); return; }
    const colors=['#1B3B2C','#8A611A','#2F6B4F','#B3402A'];
    const profile={
      id: data.user.id, name, email, city, state, bio:'',
      rating:0, rating_count:0, sales_count:0, purchases_count:0,
      initials:initialsOf(name),
      color:colors[Math.floor(Math.random()*colors.length)],
      verified:false, joined:new Date().toISOString().slice(0,10),
    };
    const {error:pe}=await sb.from('profiles').insert(profile);
    if(pe){
      if(!data.session){ toast('Conta criada! Confirme o seu e-mail e depois entre no site.'); go('#/login'); return; }
      toast('Erro ao criar perfil: '+pe.message); return;
    }
    await loadSupabaseUser(data.user);
    toast('Conta criada! Bem-vindo(a), '+name.split(' ')[0]+'.');
    go('#/perfil');
  },
  async 'edit-profile'(form){
    const user = currentUser();
    const idx = STORE.users.findIndex(u=>u.id===user.id);
    if(idx>=0){
      STORE.users[idx].name = fv(form,'fullName').trim()||user.name;
      STORE.users[idx].city = fv(form,'city').trim()||user.city;
      STORE.users[idx].state = fv(form,'state')||user.state;
      STORE.users[idx].bio = fv(form,'bio').trim();
      STORE.users[idx].initials = initialsOf(STORE.users[idx].name);
      saveState();
      if(isRealUser(user.id)){
        await sb.from('profiles').update({
          name: STORE.users[idx].name, city: STORE.users[idx].city,
          state: STORE.users[idx].state, bio: STORE.users[idx].bio,
          initials: STORE.users[idx].initials,
        }).eq('id', user.id);
      }
    }
    toast('Perfil atualizado.');
    render();
  },
  async 'ask-question'(form){
    const pid = form.dataset.productId, text = fv(form,'question').trim().slice(0,1000);
    if(!text) return;
    const user = currentUser(), p = productById(pid);
    if(!user || !p) return;
    let q = {id:'q'+Date.now(), buyerId:user.id, buyer:user.name, text, answer:null, date:new Date().toISOString().slice(0,10)};
    if(isRealUser(p.sellerId)){
      if(!isRealUser(user.id)){ toast('Para perguntar neste anúncio, entre com a sua conta.'); return; }
      const btn = form.querySelector('button[type=submit]'); if(btn) btn.disabled = true;
      const {data, error} = await sb.from('questions').insert({product_id: pid, buyer_id: user.id, buyer_name: user.name, text}).select('id,product_id,buyer_id,buyer_name,text,answer,created_at').single();
      if(btn) btn.disabled = false;
      if(error || !data){ console.warn('Supabase question:', error); toast('Não conseguimos enviar a pergunta. Tente de novo.'); return; }
      q = sbQuestionToLocal(data);
    }
    if(!STORE.questions[pid]) STORE.questions[pid]=[];
    STORE.questions[pid].push(q);
    saveState();
    toast('Pergunta enviada ao vendedor!');
    render();
    keepInView('#qa-section');
  },
  async 'answer-question'(form){
    const pid=form.dataset.productId, qid=form.dataset.questionId, answer=fv(form,'answer').trim().slice(0,1000);
    if(!answer) return;
    const list = STORE.questions[pid]||[];
    const q = list.find(x=>x.id===qid);
    if(!q) return;
    const p = productById(pid);
    if(p && isRealUser(p.sellerId)){
      const {error} = await sb.from('questions').update({answer}).eq('id', qid);
      if(error){ console.warn('Supabase answer:', error); toast('Não conseguimos publicar a resposta. Tente de novo.'); return; }
    }
    q.answer=answer; saveState();
    toast('Resposta publicada!');
    render();
    if(location.hash.startsWith('#/produto/')) keepInView('#qa-section');
  },
  'offer-amount'(form){
    const pid = form.dataset.productId, amount = Math.round(Number(fv(form,'amount'))*100)/100;
    const p = productById(pid);
    if(!p) return;
    if(!amount || amount<=0){ toast('Digite o valor da sua oferta.'); return; }
    if(amount >= p.price){ toast('A oferta precisa ser menor que '+money(p.price)+'. Para pagar o preço anunciado, use Comprar.'); return; }
    if(myPendingOffer(pid)){ closeModal(); toast('Você já tem uma oferta aguardando resposta neste anúncio.'); return; }
    const user = currentUser();
    const offer = {id:'o'+Date.now(), productId:pid, buyerId:user.id, buyerName:user.name, amount, status:'pendente', date:new Date().toISOString().slice(0,10), message: fv(form,'message').trim()};
    STORE.offers.unshift(offer);
    saveState(); closeModal();
    toast('Oferta enviada! O vendedor vai analisar seu valor.');
    syncOfferToSupabase(offer, pid);
    if(location.hash.startsWith('#/produto/')) render();
  },
  'counter-offer'(form){
    const oid = form.dataset.offerId, amount = Number(fv(form,'amount'));
    const o = STORE.offers.find(x=>x.id===oid);
    if(o && amount>0){ o.status = 'Contraproposta: '+money(amount); saveState(); }
    closeModal();
    toast('Contraproposta enviada ao comprador (simulado).');
    render();
  },
  async 'wizard-step'(form, e){
    const dir = e.submitter ? e.submitter.value : 'next';
    const kind = form.dataset.kind, editId = form.dataset.editId || null, step = Number(form.dataset.step);
    collectFormIntoDraft(form, WIZARD_DATA);
    if(dir==='back'){ go(`#/vendedor/cadastrar/${kind}${editId?'/'+editId:''}?step=${step-1}`); return; }
    if(dir==='next'){ go(`#/vendedor/cadastrar/${kind}${editId?'/'+editId:''}?step=${step+1}`); return; }
    if(dir==='draft'){ if(!await finalizeWizardProduct(kind, editId, 'rascunho')) return; toast('Rascunho salvo.'); go('#/vendedor/anuncios?status=rascunho'); return; }
    if(dir==='publish'){ const prod = await finalizeWizardProduct(kind, editId, 'ativo'); if(!prod) return; toast('Anúncio publicado!'); go('#/produto/'+prod.id); return; }
  },
  async 'simple-listing'(form, e){
    const dir = e.submitter ? e.submitter.value : 'publish';
    const kind = form.dataset.kind, editId = form.dataset.editId || null;
    collectFormIntoDraft(form, WIZARD_DATA);
    const status = dir==='draft' ? 'rascunho' : 'ativo';
    const prod = await finalizeWizardProduct(kind, editId, status);
    if(!prod) return;
    toast(status==='rascunho' ? 'Rascunho salvo.' : 'Anúncio publicado!');
    go(status==='rascunho' ? '#/vendedor/anuncios?status=rascunho' : '#/produto/'+prod.id);
  },
  'checkout-step'(form, e){
    const dir = e.submitter ? e.submitter.value : 'next';
    const step = Number(form.dataset.step), pid = form.dataset.productId, p = productById(pid);
    if(step===2){
      const zipDigits = fv(form,'zip').replace(/\D/g,'');
      if(dir!=='back' && zipDigits.length!==8){ toast('Confira o CEP: ele tem 8 números, ex.: 90000-000.'); return; }
      CHECKOUT_DATA.address = {name:fv(form,'fullName'), street:fv(form,'street'), city:fv(form,'city'), state:fv(form,'state'), zip:zipDigits.replace(/^(\d{5})(\d{3})$/,'$1-$2')};
    }
    if(step===3) CHECKOUT_DATA.freight = fv(form,'freight') || CHECKOUT_DATA.freight;
    if(step===4){
      CHECKOUT_DATA.payment = fv(form,'payment') || CHECKOUT_DATA.payment;
      if(CHECKOUT_DATA.payment==='cartao'){
        CHECKOUT_DATA.card = { number:fv(form,'cardNumber'), name:fv(form,'cardName'), exp:fv(form,'cardExp'), cvv:fv(form,'cardCvv') };
      }
    }
    if(dir==='back'){ go(`#/checkout/${pid}?step=${step-1}`); return; }
    if(step<4){ go(`#/checkout/${pid}?step=${step+1}`); return; }
    const order = createOrderFromCheckout(p);
    if(!order){ toast(CHECKOUT_UNAVAILABLE_MSG); return; }
    toast('Compra realizada com sucesso!');
    go(`#/compras/${order.id}?success=1`);
  },
  'add-tracking'(form){
    const oid = form.dataset.orderId;
    const o = STORE.orders.find(x=>x.id===oid);
    const code = fv(form,'trackingCode').trim().toUpperCase();
    if(!o || !code){ toast('Informe o código de rastreamento dos Correios.'); return; }
    const now = new Date().toISOString();
    o.deliveryMethod = 'correios';
    o.trackingCode = code;
    o.shippedAt = now;
    o.trackingStatus = TRACKING_STATUS.ENVIADO;
    o.trackingRaw = MOCK_EVENT_TEXT.ENVIADO;
    o.trackingHistory = [{status:TRACKING_STATUS.ENVIADO, rawStatus:MOCK_EVENT_TEXT.ENVIADO, at:now}];
    o.lastCheckedAt = now;
    o.orderStatus = 'enviado';
    saveState();
    toast('Envio confirmado! O comprador já pode acompanhar a entrega.');
    render();
  },
  'fitting-step'(form, e){
    const dir = e.submitter ? e.submitter.value : 'next';
    const step = form.dataset.step;
    fittingCollectStep(form, step, FITTING_DATA);
    saveFittingDraft();
    const seq = fittingStepSequence(FITTING_DATA);
    let idx = seq.indexOf(step);
    if(idx<0) idx = 0;
    if(dir==='back'){
      if(idx>0) go('#/fitting?step='+seq[idx-1]); else go('#/');
      return;
    }
    if(idx>=seq.length-1){
      finalizeFittingProfile();
      // Small flourish on the still-live DOM before the full re-render swaps
      // in the results screen — the ball rolls to the flag and "falls in".
      const ball = qs('.fit-progress-ball');
      if(ball){
        ball.style.left = '100%';
        ball.classList.add('holed');
        setTimeout(()=>go('#/fitting?step=resultado'), 420);
        return;
      }
      go('#/fitting?step=resultado');
      return;
    }
    go('#/fitting?step='+seq[idx+1]);
  },
};

/* ============================================================
   CLICK ACTIONS
   ============================================================ */
const ACTIONS = {
  'toggle-fav'(el){ toggleFavorite(el.dataset.id); render(); },
  'toggle-filters'(){ FILTERS_OPEN = !FILTERS_OPEN; const panel=document.getElementById('filters-panel'); if(panel) panel.classList.toggle('open', FILTERS_OPEN); if(!FILTERS_OPEN){ const r=document.querySelector('.search-results, .grid-products'); if(r) r.scrollIntoView({block:'start'}); } },
  'reset-demo'(){ if(confirm('Reiniciar todos os dados de demonstração? Isso apaga anúncios, favoritos e a conta criados neste protótipo.')) resetDemoData(); },
  'close-modal'(){ closeModal(); },
  async 'login-google'(el){
    const next = el.dataset.next || '/';
    await signInWithGoogle(next);
  },
  async 'logout'(){
    if(isRealUser(STORE.currentUserId)) await sb.auth.signOut();
    STORE.currentUserId=null; STORE.orders=buildSeedOrders(); STORE.offers=OFFERS.map(o=>({...o}));
    STORE.products=ALL_PRODUCTS.map(p=>({...p,photos:[...p.photos]})); STORE.favorites=[];
    saveState(); closeModal(); go('#/'); toast('Você saiu da sua conta.');
  },
  async 'switch-account'(el){
    const next = safeNextPath(el.dataset.next||'/');
    if(isRealUser(STORE.currentUserId)) await sb.auth.signOut();
    STORE.currentUserId = null; saveState();
    const target = '#/login?next='+encodeURIComponent(next);
    if(location.hash===target) render(); else go(target);
  },
  'quick-login'(el){ const id=el.dataset.id, next=el.dataset.next||'/'; doLogin(id, next); toast('Entrou como '+sellerById(id).name.split(' ')[0]+'.'); },
  async 'forgot-password'(el,e){
    const email = prompt('Digite seu e-mail para recuperar a senha:');
    if(!email) return;
    const {error} = await sb.auth.resetPasswordForEmail(email);
    if(error){ toast('Erro: '+error.message); return; }
    toast('E-mail de recuperação enviado para '+email+'.');
  },
  'gallery-select'(el){
    const container = el.closest('[data-product-id]');
    const p = productById(container.dataset.productId);
    const idx = Number(el.dataset.index);
    const main = document.getElementById('gallery-main');
    if(main) main.innerHTML = p.photos[idx];
    const cap = document.getElementById('gallery-cap');
    if(cap) cap.textContent = photoCaption(p, idx);
    qsa('.gallery-thumb', container).forEach((t,i)=>t.classList.toggle('active', i===idx));
  },
  'buy-now'(el){
    const pid = el.dataset.id;
    if(!isLoggedIn()){ go('#/login?next='+encodeURIComponent('/checkout/'+pid)); return; }
    go('#/checkout/'+pid);
  },
  'make-offer'(el){
    const pid = el.dataset.id;
    if(!isLoggedIn()){ go('#/login?next='+encodeURIComponent(currentPathFull())); return; }
    openOfferModal(pid);
  },
  async 'set-status'(el){
    const idx = STORE.products.findIndex(p=>p.id===el.dataset.id);
    if(idx<0) return;
    const p = STORE.products[idx], status = el.dataset.status;
    if(!['ativo','pausado'].includes(status) || p.sellerId!==STORE.currentUserId) return;
    if(isRealUser(p.sellerId)){
      el.disabled = true;
      const {error} = await sb.from('products').update({status, data:{...p, status}}).eq('id', p.id).eq('seller_id', p.sellerId);
      el.disabled = false;
      if(error){ console.warn('Supabase status:', error); toast('Não conseguimos mudar o anúncio agora. Tente de novo.'); return; }
    }
    p.status = status; saveState(); toast(status==='ativo'?'Anúncio reativado.':'Anúncio pausado.'); render();
  },
  async 'delete-listing'(el){
    const p = productById(el.dataset.id);
    if(!p || p.sellerId!==STORE.currentUserId || p.status==='vendido') return;
    const draft = p.status==='rascunho';
    if(!confirm(draft ? 'Excluir este rascunho? Essa ação não pode ser desfeita.' : 'Excluir este anúncio? Ele sai do site para todos e essa ação não pode ser desfeita.')) return;
    if(isRealUser(p.sellerId)){
      const {error} = await sb.from('products').delete().eq('id', p.id).eq('seller_id', p.sellerId);
      if(error){ console.warn('Supabase delete:', error); toast('Não conseguimos excluir agora. Tente de novo.'); return; }
    }
    STORE.products = STORE.products.filter(x=>x.id!==p.id);
    saveState(); toast(draft ? 'Rascunho excluído.' : 'Anúncio excluído.'); render();
  },
  'choose-correios-delivery'(el){
    const o = STORE.orders.find(x=>x.id===el.dataset.id);
    if(o && o.orderStatus==='aguardando_envio'){ o.deliveryMethod='correios'; saveState(); render(); }
  },
  'choose-local-delivery'(el){
    const o = STORE.orders.find(x=>x.id===el.dataset.id);
    if(o && o.orderStatus==='aguardando_envio'){ o.deliveryMethod='local'; o.localType=el.dataset.kind; saveState(); render(); }
  },
  'confirm-local-delivery'(el){
    const o = STORE.orders.find(x=>x.id===el.dataset.id);
    if(o && o.deliveryMethod==='local' && o.orderStatus==='aguardando_envio'){
      markOrderDelivered(o); saveState(); toast('Entrega confirmada!'); render();
    }
  },
  async 'poll-tracking-now'(el){
    const o = STORE.orders.find(x=>x.id===el.dataset.id);
    if(!o) return;
    toast('Consultando status nos Correios…');
    const changed = await pollTrackingForOrder(o);
    checkAutoRelease(o);
    render();
    if(!changed) toast('Nenhuma atualização nova por enquanto. Status: '+(TRACKING_STATUS_LABEL[o.trackingStatus]||'—'));
  },
  async 'sim-tracking-status'(el){
    const o = STORE.orders.find(x=>x.id===el.dataset.id);
    if(!o || o.deliveryMethod!=='correios' || !o.trackingCode) return;
    const target = el.dataset.status;
    const leg = MOCK_JOURNEY.find(l=>l.status===target);
    o._forceProblem = false;
    if(leg) o.shippedAt = new Date(Date.now()-leg.afterMs-1000).toISOString();
    toast('[Demo] Consultando Correios…');
    await pollTrackingForOrder(o);
    checkAutoRelease(o);
    render();
  },
  async 'sim-tracking-problem'(el){
    const o = STORE.orders.find(x=>x.id===el.dataset.id);
    if(!o) return;
    o._forceProblem = true;
    await pollTrackingForOrder(o);
    render();
    toast('[Demo] Simulando problema na entrega.');
  },
  'confirm-received'(el){
    const o = STORE.orders.find(x=>x.id===el.dataset.id);
    if(o && o.orderStatus==='protecao'){
      o.orderStatus='concluido'; o.paymentReleasedAt=new Date().toISOString(); o.paymentReleaseReason='confirmado_comprador';
      saveState(); toast('Recebimento confirmado! Pagamento liberado ao vendedor.'); render();
    }
  },
  'report-delivery-problem'(el){
    const o = STORE.orders.find(x=>x.id===el.dataset.id);
    if(o && o.orderStatus==='protecao'){
      o.orderStatus='em_disputa'; saveState(); toast('Pedido em disputa. O pagamento permanece bloqueado até a resolução.'); render();
    }
  },
  'simulate-auto-release'(el){
    const o = STORE.orders.find(x=>x.id===el.dataset.id);
    if(o && o.orderStatus==='protecao'){
      o.orderStatus='concluido'; o.paymentReleasedAt=new Date().toISOString(); o.paymentReleaseReason='liberacao_automatica';
      saveState(); toast('[Demo] 48h simuladas: pagamento liberado automaticamente ao vendedor.'); render();
    }
  },
  'offer-accept'(el){ const o=STORE.offers.find(x=>x.id===el.dataset.id); if(o){ o.status='aceita'; saveState(); toast('Oferta aceita! O comprador foi notificado (simulado).'); render(); if(isRealUser(STORE.currentUserId)) sb.from('offers').update({data:o}).eq('id',o.id).then(()=>{}); } },
  'offer-decline'(el){ const o=STORE.offers.find(x=>x.id===el.dataset.id); if(o){ o.status='recusada'; saveState(); toast('Oferta recusada.'); render(); if(isRealUser(STORE.currentUserId)) sb.from('offers').update({data:o}).eq('id',o.id).then(()=>{}); } },
  'offer-counter'(el){ openCounterOfferModal(el.dataset.id); },
  'refazer-fitting'(){ STORE.fittingDraft=null; STORE.fittingProfile=null; saveState(); FITTING_DATA=null; FITTING_STEP=null; go('#/fitting'); },
  'save-fitting-profile'(){ saveState(); toast('Perfil de fitting salvo!'); },
  'save-fitting-alert'(){ STORE.fittingAlert = true; saveState(); toast('Pronto! Vamos te avisar quando aparecer um taco ideal para o seu perfil.'); },
  'talk-club-builder'(){ toast('Em breve: converse com um club builder parceiro direto pela plataforma.'); },
};

const CHANGE_ACTIONS = {
  'apply-sort'(el){ const {params}=parseHash(); const p=new URLSearchParams(params.toString()); p.set('sort', el.value); go('#/busca?'+p.toString()); },
  'apply-seller'(el){ const {params}=parseHash(); const p=new URLSearchParams(params.toString()); if(el.value) p.set('seller', el.value); else p.delete('seller'); go('#/busca?'+p.toString()); },
  async 'photo-input'(el){
    const file = el.files && el.files[0];
    if(!file) return;
    const label = el.dataset.label;
    const form = el.closest('form');
    if(form && WIZARD_DATA) collectFormIntoDraft(form, WIZARD_DATA);
    const slot = el.closest('.photo-slot');
    if(slot) slot.innerHTML = `<span class="hint" style="font-size:10px">Enviando foto…</span>`;
    try{
      // Redimensionar antes de enviar (max 1600px, qualidade 0.85)
      const dataUrl = await readAndResizeImage(file, 1600);

      // Tentar enviar ao Supabase Storage se usuário real estiver logado
      if(isRealUser(STORE.currentUserId)){
        const { data:{ session } } = await sb.auth.getSession();
        if(session){
          // Converter dataUrl para blob sem fetch(): a CSP (connect-src) bloqueia fetch de data: URLs
          const blob = dataUrlToBlob(dataUrl);
          // readAndResizeImage sempre gera JPEG, então a extensão é sempre .jpg (mesmo vindo de .heic/.png)
          const path = `${STORE.currentUserId}/${Date.now()}-${slugify(label)}.jpg`;
          const { data: uploaded, error: upErr } = await sb.storage
            .from('product-photos').upload(path, blob, { contentType: blob.type, upsert: false });
          if(!upErr && uploaded){
            const { data: { publicUrl } } = sb.storage.from('product-photos').getPublicUrl(path);
            if(!WIZARD_DATA.photoUploads) WIZARD_DATA.photoUploads = {};
            WIZARD_DATA.photoUploads[label] = publicUrl;
            render();
            return;
          }
          if(upErr) console.error('Upload da foto para o Storage falhou:', upErr);
        }
      }
      // Fallback: data URL local (usuários demo ou falha no upload)
      if(!WIZARD_DATA.photoUploads) WIZARD_DATA.photoUploads = {};
      WIZARD_DATA.photoUploads[label] = dataUrl;
    }catch(err){ toast('Não foi possível carregar essa foto. Tente novamente.'); }
    render();
  },
  'fit-tipos-change'(el){
    const form = el.closest('form');
    if(!form) return;
    const any = qsa('input[name="tipos"]:checked', form).length>0;
    const btn = form.querySelector('button[name="dir"][value="next"]');
    if(btn) btn.disabled = !any;
  },
  'fit-distance-input'(el){
    const form = el.closest('form');
    if(!form) return;
    const slider = form.querySelector('input[name="iron7Distance"]');
    if(!slider) return;
    const unitEl = form.querySelector('input[name="distanceUnit"]:checked');
    const isYd = unitEl && unitEl.value==='yd';
    const meters = Number(slider.value);
    const display = isYd ? Math.round(meters/0.9144) : meters;
    const out = document.getElementById('fit-distance-value');
    if(out) out.innerHTML = `${display}<small>${isYd?'jardas':'metros'}</small>`;
  },
};

/* ============================================================
   GLOBAL EVENT DELEGATION
   ============================================================ */
document.addEventListener('click', function(e){
  if(e.target.classList && e.target.classList.contains('modal-overlay')){ closeModal(); return; }
  if(e.target.closest('.modal-close')){ closeModal(); return; }

  const actionEl = e.target.closest('[data-action]');
  if(actionEl){
    const action = actionEl.getAttribute('data-action');
    const handler = ACTIONS[action];
    if(handler){ e.preventDefault(); handler(actionEl, e); }
    return;
  }
  const navEl = e.target.closest('[data-nav]');
  if(navEl){ e.preventDefault(); go(navEl.getAttribute('data-nav')); return; }

  if(!e.target.closest('.modal-box') && !e.target.closest('[data-menu-toggle]')){
    // click elsewhere while account menu modal open is handled by overlay check above
  }
});

document.addEventListener('submit', function(e){
  const form = e.target;
  const kind = form.getAttribute('data-form');
  if(!kind) return;
  e.preventDefault();
  const handler = FORM_HANDLERS[kind];
  if(handler) handler(form, e);
});

document.addEventListener('change', function(e){
  const actionEl = e.target.closest('[data-action]');
  if(actionEl){
    const action = actionEl.getAttribute('data-action');
    if(CHANGE_ACTIONS[action]) CHANGE_ACTIONS[action](actionEl, e);
  }
  const onchangeEl = e.target.closest('[data-onchange]');
  if(onchangeEl){
    const action = onchangeEl.getAttribute('data-onchange');
    if(CHANGE_ACTIONS[action]) CHANGE_ACTIONS[action](onchangeEl, e);
  }
});

// Mirrors the 'change' delegation above but fires on every 'input' tick —
// needed for the fitting sliders' live number readout while dragging
// (native range inputs only fire 'change' on release).
document.addEventListener('input', function(e){
  const oninputEl = e.target.closest('[data-oninput]');
  if(oninputEl){
    const action = oninputEl.getAttribute('data-oninput');
    if(CHANGE_ACTIONS[action]) CHANGE_ACTIONS[action](oninputEl, e);
  }
});

document.addEventListener('keydown', function(e){
  if(e.key==='Escape'){ closeModal(); if(document.activeElement && document.activeElement.closest && document.activeElement.closest('.topbar')) document.activeElement.blur(); }
  if(e.key==='Enter' && e.target.matches && e.target.matches('[data-nav][tabindex], [data-menu-toggle][tabindex]')){ e.target.click(); }
});

/* ============================================================
   INTERACTIONS — golf-ball cursor, pointer parallax, mega menu
   ============================================================ */
const BallCursor = (function(){
  const fine = window.matchMedia && matchMedia('(hover:hover) and (pointer:fine)').matches;
  if(!fine) return {refresh(){}};
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cur = document.createElement('div');
  cur.id = 'ballcur'; cur.setAttribute('aria-hidden','true');
  cur.innerHTML = '<span class="bc-ring"></span><span class="bc-ball"><i></i></span><span class="bc-label"></span>';
  document.body.appendChild(cur);
  const ball = cur.querySelector('.bc-ball'), label = cur.querySelector('.bc-label');
  const TEXTY = 'input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]):not([type=submit]),textarea,select,[contenteditable="true"]';
  const LINKY = 'a,button,[data-nav],[data-action],[data-menu-toggle],label,summary,.chip,.tab,[role=button],input,.gallery-thumb,.photo-slot';
  let mx=-100, my=-100, tx=-100, ty=-100, x=-100, y=-100, rx=0, ry=0, raf=0, seen=false, holed=false, saidGimme=false;

  function frame(){
    raf = 0;
    const k = reduce ? 1 : .32;
    const nx = x+(tx-x)*k, ny = y+(ty-y)*k;
    rx += (nx-x)*.6; ry += (ny-y)*.6;       // the dimples roll with the distance travelled
    x = nx; y = ny;
    cur.style.transform = 'translate3d('+x.toFixed(1)+'px,'+y.toFixed(1)+'px,0)';
    ball.style.setProperty('--rx', rx.toFixed(1)+'px');
    ball.style.setProperty('--ry', ry.toFixed(1)+'px');
    if(Math.abs(tx-x)>.15 || Math.abs(ty-y)>.15) raf = requestAnimationFrame(frame);
  }
  function kick(){ if(!raf) raf = requestAnimationFrame(frame); }
  function setState(t){
    if(holed) return;
    let st = '', text = '';
    if(t && t.closest){
      if(t.closest(TEXTY)) st = 'is-hidden';
      else{
        const el = t.closest('[data-cursor],'+LINKY);
        if(el){
          if(el.hasAttribute('data-cursor')){ st='is-view'; text=el.getAttribute('data-cursor'); }
          else st = 'is-link';
        }
      }
    }
    cur.classList.toggle('is-hidden', st==='is-hidden');
    cur.classList.toggle('is-view', st==='is-view');
    cur.classList.toggle('is-link', st==='is-link');
    if(text) label.textContent = text;
  }
  function dropIn(cup){
    if(holed) return;
    holed = true;
    const r = cup.getBoundingClientRect();
    tx = r.left+r.width/2; ty = r.top+r.height/2; kick();
    cur.classList.remove('is-link','is-view','is-hidden');
    setTimeout(()=>cur.classList.add('is-holed'), 170);
    if(!saidGimme){ saidGimme = true; setTimeout(()=>toast('Essa é gimme. Bola dada!'), 520); }
    setTimeout(()=>{ cur.classList.remove('is-holed'); holed=false; tx=mx; ty=my; kick(); refresh(); }, 1250);
  }
  function refresh(){
    if(!seen) return;
    setState(document.elementFromPoint(mx, my));
  }
  document.addEventListener('mousemove', e=>{
    mx = e.clientX; my = e.clientY;
    if(!seen){ seen = true; x = tx = mx; y = ty = my; document.documentElement.classList.add('ballcursor'); cur.classList.add('on'); setState(e.target); }
    if(holed) return;
    tx = mx; ty = my; kick();
  }, {passive:true});
  document.addEventListener('mouseover', e=>{
    setState(e.target);
    const cup = e.target.closest && e.target.closest('[data-cup]');
    if(cup) dropIn(cup);
  }, {passive:true});
  document.addEventListener('mousedown', e=>{
    cur.classList.add('is-down');
    if(reduce) return;
    const d = document.createElement('span'); d.className = 'divot';
    d.style.left = e.clientX+'px'; d.style.top = e.clientY+'px';
    document.body.appendChild(d); setTimeout(()=>d.remove(), 600);
  }, {passive:true});
  document.addEventListener('mouseup', ()=>cur.classList.remove('is-down'), {passive:true});
  document.documentElement.addEventListener('mouseleave', ()=>cur.classList.remove('on'));
  document.documentElement.addEventListener('mouseenter', ()=>{ if(seen) cur.classList.add('on'); });
  return {refresh};
})();

/* pointer parallax: any [data-tilt] element gets --tx / --ty in [-1, 1] */
(function(){
  let tiltEl = null;
  document.addEventListener('mousemove', e=>{
    const t = e.target.closest ? e.target.closest('[data-tilt]') : null;
    if(tiltEl && tiltEl!==t){ tiltEl.style.removeProperty('--tx'); tiltEl.style.removeProperty('--ty'); }
    tiltEl = t;
    if(!t) return;
    const r = t.getBoundingClientRect();
    t.style.setProperty('--tx', (((e.clientX-r.left)/r.width)*2-1).toFixed(3));
    t.style.setProperty('--ty', (((e.clientY-r.top)/r.height)*2-1).toFixed(3));
  }, {passive:true});
})();

/* mega menu: hovering a link swaps the preview tile; picking one closes the panel */
(function(){
  const bar = document.getElementById('topbar');
  bar.addEventListener('mouseover', e=>{
    const a = e.target.closest('[data-preview]');
    if(!a) return;
    const f = a.closest('.mega-inner').querySelector('.mega-feature');
    if(!f) return;
    const img = f.querySelector('img'), src = IMG(a.dataset.preview);
    if(img.getAttribute('src')!==src) img.setAttribute('src', src);
    f.style.setProperty('--plate', 'var(--plate-'+a.dataset.plate+')');
  });
  bar.addEventListener('click', e=>{
    if(e.target.closest('.mega-panel a, .nav-item>a')){
      bar.classList.add('mega-closed');
      if(document.activeElement && document.activeElement.blur) document.activeElement.blur();
    }
  });
  bar.addEventListener('mouseleave', ()=>bar.classList.remove('mega-closed'));
})();


window.addEventListener('hashchange', render);

/* ============================================================
   DEV PANEL — só acessível para admin, desligado quando não-fake
   Rota: #/dev, #/dev/emails, #/dev/payments, #/dev/tracking
   ============================================================ */
const IS_DEV = typeof Deno === 'undefined'; // sempre true no browser; indica que é frontend

function devShell(active, title, inner){
  if(!isAdmin()) return section(`<div class="wrap section">${emptyState('shield','Área restrita','Painel de desenvolvimento só para admins.')}</div>`);
  const tabs = [
    {key:'geral',    href:'#/dev',          label:'Visão geral'},
    {key:'payments', href:'#/dev/payments',  label:'Pagamentos'},
    {key:'tracking', href:'#/dev/tracking',  label:'Rastreio'},
    {key:'emails',   href:'#/dev/emails',    label:'E-mails'},
  ];
  return section(`
    <div class="wrap page-head">
      <div class="eyebrow" style="margin-bottom:8px;color:var(--color-accent-strong)">🛠 Painel de desenvolvimento</div>
      <h1>${title}</h1>
      <p class="adm-lede">Este painel só existe quando os provedores estão em modo <code>fake</code>. Em produção, não aparece.</p>
    </div>
    <div class="wrap section-tight">
      <div class="chip-row" style="margin-bottom:24px">
        ${tabs.map(t=>`<a class="chip ${t.key===active?'active':''}" href="${t.href}">${t.label}</a>`).join('')}
      </div>
      ${inner}
    </div>
  `);
}

async function devCallAction(action, payload={}){
  try {
    const { data:{ session } } = await sb.auth.getSession();
    if(!session) { toast('Faça login como admin.'); return null; }
    const r = await sb.functions.invoke('dev-actions', { body: { action, payload } });
    if(r.error) throw r.error;
    return r.data;
  } catch(e){ toast('Erro: '+String(e.message||e)); return null; }
}

function viewDevOverview(){
  return devShell('geral','Dev — Visão geral',`
    <div class="stat-row adm-kpis">
      <div class="stat-tile"><div class="n">fake</div><div class="l">PAYMENTS_PROVIDER</div></div>
      <div class="stat-tile"><div class="n">fake</div><div class="l">SHIPPING_PROVIDER</div></div>
      <div class="stat-tile"><div class="n">fake</div><div class="l">EMAIL_PROVIDER</div></div>
    </div>
    <div class="card card-pad" style="margin-top:20px">
      <div class="adm-card-head"><h3>Acesso rápido</h3></div>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <a class="btn btn-outline btn-sm" href="#/dev/payments">Ver pagamentos pendentes</a>
        <a class="btn btn-outline btn-sm" href="#/dev/emails">Ver e-mails enviados</a>
        <a class="btn btn-outline btn-sm" href="#/dev/tracking">Avançar rastreio</a>
        <button class="btn btn-primary btn-sm" data-action="dev-run-email-processor">Processar fila de e-mails agora</button>
      </div>
    </div>
    <div class="card card-pad" style="margin-top:14px">
      <div class="adm-card-head"><h3>Documentação</h3></div>
      <ul style="font-size:13.5px;line-height:2">
        <li><a href="https://github.com/jphoerde/gimme-golf-shop/blob/main/docs/integracoes.md">docs/integracoes.md</a> — status de cada integração</li>
        <li><a href="https://github.com/jphoerde/gimme-golf-shop/blob/main/docs/roteiro-go-live.md">docs/roteiro-go-live.md</a> — como trocar fake → real</li>
        <li><a href="https://github.com/jphoerde/gimme-golf-shop/blob/main/docs/setup-contas.md">docs/setup-contas.md</a> — guia de contas para abrir</li>
      </ul>
    </div>
  `);
}

let devPayments = [], devEmails = [], devOrders = [];

async function viewDevPayments(){
  const data = await devCallAction('list.pending_payments');
  devPayments = data?.items ?? [];
  return devShell('payments','Dev — Pagamentos pendentes', devPayments.length
    ? admTable(
        [{label:'Intent ID'},{label:'Produto'},{label:'Valor',num:1},{label:'Status'},{label:'Expira'},{label:'Ações'}],
        devPayments.map(p=>`<tr>
          <td class="mono">${p.id.slice(0,8)}</td>
          <td>${p.product_id}</td>
          <td class="num mono">${money((p.amount_cents+p.freight_cents)/100)}</td>
          <td><span class="pill pill-paused">${p.status}</span></td>
          <td class="nowrap">${p.expires_at ? new Date(p.expires_at).toLocaleString('pt-BR',{hour:'2-digit',minute:'2-digit'}) : '—'}</td>
          <td class="adm-actions">
            <button class="btn btn-ghost btn-xs" data-action="dev-payment-confirm" data-id="${p.id}">Confirmar</button>
            <button class="btn btn-ghost btn-xs adm-danger" data-action="dev-payment-fail" data-id="${p.id}">Recusar</button>
            <button class="btn btn-ghost btn-xs adm-danger" data-action="dev-payment-expire" data-id="${p.id}">Expirar</button>
          </td>
        </tr>`)
      )
    : '<p class="adm-nothing">Nenhum pagamento pendente. Faça um checkout para criar um.</p>'
  );
}

async function viewDevEmails(){
  const data = await devCallAction('list.email_jobs');
  devEmails = data?.items ?? [];
  return devShell('emails','Dev — E-mails', devEmails.length
    ? admTable(
        [{label:'Tipo'},{label:'Para'},{label:'Assunto'},{label:'Status'},{label:'Enviado'}],
        devEmails.map(e=>`<tr>
          <td class="mono" style="font-size:11px">${e.type}</td>
          <td>${e.recipient_email}</td>
          <td>${escapeHtml(e.subject)}</td>
          <td><span class="pill ${e.status==='sent'?'pill-active':e.status==='failed'?'pill-cancelled':'pill-paused'}">${e.status}</span></td>
          <td class="nowrap">${e.sent_at ? fmtDate(e.sent_at) : '—'}</td>
        </tr>`)
      )
    : '<p class="adm-nothing">Nenhum e-mail enviado ainda. Confirme um pagamento para disparar.</p>'
  );
}

async function viewDevTracking(){
  const data = await devCallAction('list.pending_orders');
  devOrders = (data?.items ?? []).filter(o=>(o.data?.orderStatus ?? '') !== 'concluido');
  const statusOptions = ['ENVIADO','EM_TRANSITO','SAIU_PARA_ENTREGA','ENTREGUE','PROBLEMA_NA_ENTREGA'];
  return devShell('tracking','Dev — Rastreio', devOrders.length
    ? `<div style="display:flex;flex-direction:column;gap:14px">
        ${devOrders.map(o=>`<div class="card card-pad">
          <div class="adm-card-head"><h3>${o.id}</h3><span>${o.data?.orderStatus ?? '—'}</span></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            ${statusOptions.map(s=>`<button class="btn btn-ghost btn-xs" data-action="dev-tracking-advance" data-order-id="${o.id}" data-status="${s}">${s.replace(/_/g,' ')}</button>`).join('')}
          </div>
        </div>`).join('')}
      </div>`
    : '<p class="adm-nothing">Nenhum pedido com rastreio ativo.</p>'
  );
}

function dispatchDev(seg, params){
  if(!isAdmin()) return section(`<div class="wrap section">${emptyState('shield','Área restrita','')}</div>`);
  if(seg.length===1) return viewDevOverview();
  switch(seg[1]){
    case 'payments': return viewDevPayments();
    case 'emails':   return viewDevEmails();
    case 'tracking': return viewDevTracking();
    default: return viewDevOverview();
  }
}

Object.assign(ACTIONS, {
  async 'dev-payment-confirm'(el){
    const r = await devCallAction('payment.confirm', { intentId: el.dataset.id });
    if(r?.ok){ toast('Pagamento confirmado! Pedido: '+r.orderId); go('#/dev/payments'); }
  },
  async 'dev-payment-fail'(el){
    const r = await devCallAction('payment.fail', { intentId: el.dataset.id, reason: 'failed' });
    if(r?.ok){ toast('Pagamento recusado.'); go('#/dev/payments'); }
  },
  async 'dev-payment-expire'(el){
    const r = await devCallAction('payment.fail', { intentId: el.dataset.id, reason: 'expired' });
    if(r?.ok){ toast('Pagamento expirado.'); go('#/dev/payments'); }
  },
  async 'dev-tracking-advance'(el){
    const r = await devCallAction('tracking.advance', { orderId: el.dataset.orderId, status: el.dataset.status });
    if(r?.ok){ toast('Evento de rastreio gravado.'); go('#/dev/tracking'); }
  },
  async 'dev-run-email-processor'(){
    const r = await devCallAction('run.email_processor');
    toast(r?.ok ? 'Fila processada.' : 'Erro ao processar fila.');
  },
});

// Link "Dev" no menu admin só se for admin
// (já adicionado no topbar para role=admin — adicionar aqui o item na nav admin)

/* ============================================================
   ADMIN PANEL
   ============================================================ */
/* ============================================================
   ADMIN — painel do administrador do marketplace
   Rotas: #/admin, /pedidos(/:id), /anuncios, /usuarios(/:id),
   /moderacao, /financeiro, /auditoria. Acesso: user.role==='admin'.
   Tudo aqui lê e escreve no STORE local; no produto real cada
   leitura vira um endpoint e cada ação grava no log de auditoria
   no servidor (ver a spec da área admin).
   ============================================================ */
const ADM_DAY = 86400000;
const ADM_OPEN = ['aguardando_envio','enviado','em_transito','saiu_para_entrega','entregue','protecao'];
const ADM_ISSUE = ['problema_entrega','em_disputa'];
const ADM_CAT_LABEL = {taco:'Tacos', bola:'Bolas', sapato:'Sapatos'};
const ADM_REMOVE_REASONS = ['Suspeita de falsificação','Descrição ou fotos não conferem','Item proibido','Anúncio duplicado','Pedido do vendedor'];
const ADM_LOG_LABEL = {
  'anuncio.pausar':'Pausou anúncio', 'anuncio.reativar':'Reativou anúncio', 'anuncio.remover':'Removeu anúncio',
  'usuario.verificar':'Verificou usuário', 'usuario.desverificar':'Removeu verificação', 'usuario.suspender':'Suspendeu usuário', 'usuario.reativar':'Reativou usuário',
  'pedido.liberar':'Liberou pagamento', 'pedido.reembolsar':'Reembolsou comprador', 'pedido.nota':'Anotou no pedido',
  'denuncia.arquivar':'Arquivou denúncia', 'denuncia.remover_anuncio':'Removeu anúncio denunciado',
  'config.comissao':'Alterou a comissão',
};

function isAdmin(){ const u = currentUser(); return !!u && u.role==='admin'; }
function admLog(action, targetType, targetId, detail){
  STORE.adminLog.unshift({id:'LOG-'+Date.now().toString(36)+Math.floor(Math.random()*90+10), at:new Date().toISOString(), adminId:STORE.currentUserId, action, targetType, targetId, detail:detail||''});
}

/* ---------- metric definitions (single source for every screen) ---------- */
function admDays(a, b){ return Math.max(0, Math.floor((new Date(b) - new Date(a)) / ADM_DAY)); }
function admSum(list, fn){ return list.reduce((t,x)=> t + fn(x), 0); }
function admMedian(nums){ if(!nums.length) return 0; const s=[...nums].sort((a,b)=>a-b), m=Math.floor(s.length/2); return s.length%2 ? s[m] : Math.round((s[m-1]+s[m])/2); }
function admPct(part, total){ return total ? Math.round(part/total*100) : 0; }
// "Novo" = declared unused by the seller; every other condition counts as usado.
function admIsNew(p){ return p.condition==='Novo' || p.condition==='Novas'; }
function admSaleOrder(p){ return STORE.orders.find(o=>o.productId===p.id && o.orderStatus!=='reembolsado'); }
// Days on the shelf: until today for open listings, until the sale for sold ones.
function admListedDays(p){
  const sale = p.status==='vendido' ? admSaleOrder(p) : null;
  return admDays(p.createdAt, sale ? sale.date : new Date());
}
// Commission is charged on the item price only; freight is passed through to the seller.
function admFee(o){ const r = o.feeRate!=null ? o.feeRate : STORE.settings.feeRate; return Math.round(o.price*r*100)/100; }
function admPayout(o){ return o.price + o.freight - admFee(o); }
function admPaid(o){ return o.price + o.freight; }
function admCounts(o){ return o.orderStatus!=='reembolsado'; }           // counts toward GMV
function admHeld(o){ return o.orderStatus!=='concluido' && o.orderStatus!=='reembolsado'; } // money still in custody
function admOrdersSince(days){
  if(!days) return STORE.orders.slice();
  const cut = Date.now() - days*ADM_DAY;
  return STORE.orders.filter(o=> new Date(o.date).getTime() >= cut);
}
function admPeople(){ return STORE.users.filter(u=>u.role!=='admin'); }
function admUserStats(u){
  const listings = STORE.products.filter(p=>p.sellerId===u.id);
  const sales = STORE.orders.filter(o=>o.sellerId===u.id && admCounts(o));
  const buys = STORE.orders.filter(o=>o.buyerId===u.id && admCounts(o));
  return {listings, active:listings.filter(p=>p.status==='ativo').length, sales, buys,
    soldValue:admSum(sales,o=>o.price), boughtValue:admSum(buys,o=>o.price)};
}
function admUnanswered(){
  const out = [];
  Object.keys(STORE.questions).forEach(pid=>{
    const p = productById(pid);
    (STORE.questions[pid]||[]).forEach(q=>{ if(!q.answer && p) out.push({q, p, days:admDays(q.date, new Date())}); });
  });
  return out.sort((a,b)=>b.days-a.days);
}
function admOpenDisputes(){ return STORE.orders.filter(o=>ADM_ISSUE.includes(o.orderStatus)); }
function admOpenReports(){ return STORE.reports.filter(r=>r.status==='aberta'); }

/* ---------- small render helpers ---------- */
function admUserCell(u, sub){
  if(!u) return '<span style="color:var(--color-ink-faint)">Usuário removido</span>';
  return `<span class="adm-user"><span class="avatar-circle" style="background:${u.color}">${u.initials}</span><span><b>${escapeHtml(u.name)}</b>${sub?`<small>${sub}</small>`:''}</span></span>`;
}
function admItemCell(p){
  if(!p) return '<span style="color:var(--color-ink-faint)">Anúncio removido</span>';
  return `<span class="adm-item"><span class="adm-thumb">${p.photos[0]||''}</span><span><b>${escapeHtml(p.brand+' '+p.model)}</b><small>${ADM_CAT_LABEL[p.category]}${p.type?' · '+p.type:''} · ${p.id}</small></span></span>`;
}
function admTable(heads, rows, emptyText){
  return `<div class="adm-table-wrap"><table class="adm-table">
    <thead><tr>${heads.map(h=>`<th${h.num?' class="num"':''}>${h.label}</th>`).join('')}</tr></thead>
    <tbody>${rows.length ? rows.join('') : `<tr><td colspan="${heads.length}" class="adm-none">${emptyText||'Nenhum registro com esses filtros.'}</td></tr>`}</tbody>
  </table></div>`;
}
function admTile(n, label, sub, tone){
  return `<div class="stat-tile${tone?' adm-tone-'+tone:''}"><div class="n">${n}</div><div class="l">${label}</div>${sub?`<div class="adm-sub">${sub}</div>`:''}</div>`;
}
function admChips(base, params, key, opts){
  const cur = params.get(key)||'';
  return `<div class="chip-row">${opts.map(([v,l,n])=>{
    const p = new URLSearchParams(params.toString());
    if(v) p.set(key, v); else p.delete(key);
    const qs = p.toString();
    return `<a class="chip ${cur===v?'active':''}" href="${base}${qs?'?'+qs:''}">${l}${n!=null?` <span class="mono" style="opacity:.6">${n}</span>`:''}</a>`;
  }).join('')}</div>`;
}
function admSearch(base, params, placeholder){
  return `<form class="adm-search" data-form="admin-search" data-base="${base}" role="search">
    ${icon('search')}<input type="text" name="q" id="adm-q" value="${escapeHtml(params.get('q')||'')}" placeholder="${placeholder}" aria-label="${placeholder}" autocomplete="off">
  </form>`;
}
function admMatch(q, ...fields){
  if(!q) return true;
  const n = s => String(s==null?'':s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'');
  const needle = n(q);
  return fields.some(f=> n(f).includes(needle));
}
function admUserStatusPill(u){
  return u.status==='suspenso' ? '<span class="pill pill-cancelled">Suspenso</span>' : '<span class="pill pill-active">Ativo</span>';
}
function admListingPill(p){
  return p.status==='cancelado' && p.removedByAdmin ? '<span class="pill pill-cancelled">Removido</span>' : pill(p.status);
}

function adminShell(activeKey, title, inner, crumbs){
  const nd = admOpenDisputes().length, nr = admOpenReports().length;
  const items = [
    {key:'geral', href:'#/admin', label:'Visão geral', ic:'grid'},
    {key:'pedidos', href:'#/admin/pedidos', label:'Pedidos', ic:'box'},
    {key:'anuncios', href:'#/admin/anuncios', label:'Anúncios', ic:'tag'},
    {key:'usuarios', href:'#/admin/usuarios', label:'Usuários', ic:'user'},
    {key:'moderacao', href:'#/admin/moderacao', label:'Moderação', ic:'shield', cnt:nd+nr},
    {key:'financeiro', href:'#/admin/financeiro', label:'Financeiro', ic:'card'},
    {key:'auditoria', href:'#/admin/auditoria', label:'Auditoria', ic:'clock'},
  ];
  return section(`
    <div class="wrap page-head">
      ${crumbs ? breadcrumb(crumbs) : '<div class="eyebrow" style="margin-bottom:8px">Painel do administrador</div>'}
      <h1>${title}</h1>
    </div>
    <div class="wrap dash-grid section-tight adm">
      <nav class="dash-side" aria-label="Seções do painel">
        ${items.map(it=>`<a href="${it.href}" class="dash-link ${it.key===activeKey?'active':''}">${icon(it.ic)}${it.label}${it.cnt?`<span class="cnt">${it.cnt}</span>`:''}</a>`).join('')}
      </nav>
      <div class="adm-main">${inner}</div>
    </div>
  `);
}
function viewAdminDenied(){
  return section(`<div class="wrap section">${emptyState('shield','Área restrita','Esta área é só para administradores do Gimme Golf Shop. Entre com uma conta de administrador para continuar.', `<a href="#/login?next=%2Fadmin" class="btn btn-primary">Trocar de conta</a>`)}</div>`);
}
function dispatchAdmin(seg, params){
  if(!isAdmin()) return viewAdminDenied();
  if(seg.length===1) return viewAdminOverview(params);
  switch(seg[1]){
    case 'pedidos': return seg[2] ? viewAdminOrder(seg[2]) : viewAdminOrders(params);
    case 'anuncios': return viewAdminListings(params);
    case 'usuarios': return seg[2] ? viewAdminUser(seg[2]) : viewAdminUsers(params);
    case 'moderacao': return viewAdminModeration();
    case 'financeiro': return viewAdminFinance();
    case 'auditoria': return viewAdminAudit();
    default: return viewNotFound();
  }
}

/* ---------- charts ---------- */
// Weekly GMV for the last `weeks` weeks. One series, so one hue and no legend;
// every bar carries a tooltip and the orders table is the tabular view.
function admWeeklyChart(weeks){
  const now = Date.now(), buckets = [];
  for(let i=weeks-1;i>=0;i--){
    const end = now - i*7*ADM_DAY, start = end - 7*ADM_DAY;
    const list = STORE.orders.filter(o=>{ const t=new Date(o.date).getTime(); return admCounts(o) && t>start && t<=end; });
    buckets.push({start, gmv:admSum(list,o=>o.price), n:list.length});
  }
  const max = Math.max(1, ...buckets.map(b=>b.gmv));
  const step = max<=2000 ? 500 : max<=5000 ? 1000 : 2000;
  const top = Math.ceil(max/step)*step;
  const ticks = [top, top/2, 0];
  const fmt = v => 'R$ '+Number(v).toLocaleString('pt-BR');
  const peak = buckets.reduce((a,b)=> b.gmv>a.gmv?b:a, buckets[0]);
  const lbl = t => new Date(t).toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'});
  return `<div class="adm-chart" role="img" aria-label="GMV por semana nas últimas ${weeks} semanas. Maior semana: ${fmt(peak.gmv)}.">
    <div class="adm-yaxis">${ticks.map(t=>`<span>${fmt(t)}</span>`).join('')}</div>
    <div class="adm-plot">
      <div class="adm-grid"><i></i><i></i><i></i></div>
      <div class="adm-bars">${buckets.map(b=>`
        <div class="adm-col" tabindex="0">
          <div class="adm-tip"><b>${fmt(b.gmv)}</b>${b.n} pedido${b.n===1?'':'s'} · semana de ${lbl(b.start)}</div>
          ${b===peak && b.gmv ? `<span class="adm-val" style="bottom:calc(${(b.gmv/top*100).toFixed(1)}% + 6px)">${fmt(b.gmv)}</span>` : ''}
          <div class="adm-bar${b.gmv?'':' zero'}" style="height:${(b.gmv/top*100).toFixed(1)}%"></div>
        </div>`).join('')}
      </div>
      <div class="adm-xaxis">${buckets.map((b,i)=>`<span>${i%2===(weeks-1)%2 ? lbl(b.start) : ''}</span>`).join('')}</div>
    </div>
  </div>`;
}
function admHBars(rows, unit){
  const max = Math.max(1, ...rows.map(r=>r.n));
  return `<div class="adm-hbars">${rows.map(r=>`
    <div class="adm-hrow"><span class="adm-hlabel">${r.label}</span>
      <span class="adm-htrack"><span class="adm-hfill" style="width:${(r.n/max*100).toFixed(1)}%"></span></span>
      <span class="adm-hval mono">${r.n}${unit||''}</span></div>`).join('')}</div>`;
}
function admMeter(part, total, labelA, labelB){
  const pa = admPct(part,total);
  return `<div class="adm-meter" role="img" aria-label="${labelA}: ${part} de ${total}">
    <div class="adm-meter-bar"><span style="width:${pa}%"></span></div>
    <div class="adm-meter-legend"><span><i class="a"></i>${labelA} <b class="mono">${part}</b> · ${pa}%</span><span><i class="b"></i>${labelB} <b class="mono">${total-part}</b> · ${100-pa}%</span></div>
  </div>`;
}

/* ============================================================
   ADMIN: VISÃO GERAL
   ============================================================ */
function viewAdminOverview(params){
  const period = params.get('p')||'30';
  const days = period==='all' ? 0 : Number(period);
  const orders = admOrdersSince(days).filter(admCounts);
  const gmv = admSum(orders, o=>o.price), fees = admSum(orders, admFee);
  const products = STORE.products, live = products.filter(p=>p.status==='ativo');
  const people = admPeople();
  const cut = days ? Date.now()-days*ADM_DAY : 0;
  const newUsers = people.filter(u=> new Date(u.joined).getTime() >= cut).length;
  const newListings = products.filter(p=> p.status!=='rascunho' && new Date(p.createdAt).getTime() >= cut).length;
  const held = STORE.orders.filter(admHeld);
  const periodLabel = days ? 'nos últimos '+days+' dias' : 'desde o início';

  // work queue
  const disputes = STORE.orders.filter(o=>o.orderStatus==='em_disputa');
  const failed = STORE.orders.filter(o=>o.orderStatus==='problema_entrega');
  const late = STORE.orders.filter(o=>o.orderStatus==='aguardando_envio' && admDays(o.date, new Date())>=2);
  const reports = admOpenReports();
  const unanswered = admUnanswered().filter(x=>x.days>=2);
  const stale = live.filter(p=>admListedDays(p)>60);
  const queue = [
    disputes.length && {n:disputes.length, tone:'danger', label:'disputa'+(disputes.length>1?'s':'')+' aguardando decisão', href:'#/admin/moderacao'},
    failed.length && {n:failed.length, tone:'danger', label:'pedido'+(failed.length>1?'s':'')+' com problema na entrega', href:'#/admin/pedidos?status=problema'},
    reports.length && {n:reports.length, tone:'warn', label:'denúncia'+(reports.length>1?'s':'')+' de anúncio para analisar', href:'#/admin/moderacao'},
    late.length && {n:late.length, tone:'warn', label:'pedido'+(late.length>1?'s':'')+' pago'+(late.length>1?'s':'')+' há 2 dias ou mais sem envio', href:'#/admin/pedidos?status=aberto'},
    unanswered.length && {n:unanswered.length, tone:'muted', label:'pergunta'+(unanswered.length>1?'s':'')+' sem resposta há mais de 48h', href:'#/admin/moderacao'},
    stale.length && {n:stale.length, tone:'muted', label:'anúncio'+(stale.length>1?'s':'')+' ativo'+(stale.length>1?'s':'')+' há mais de 60 dias', href:'#/admin/anuncios?idade=60'},
  ].filter(Boolean);

  const recent = STORE.orders.slice().sort((a,b)=> b.date.localeCompare(a.date) || b.id.localeCompare(a.id)).slice(0,5);

  return adminShell('geral','Visão geral', `
    <div class="adm-bar-top">
      <p class="adm-lede">Números do marketplace ${periodLabel}.</p>
      ${admChips('#/admin', new URLSearchParams({p:period}), 'p', [['7','7 dias'],['30','30 dias'],['90','90 dias'],['all','Tudo']])}
    </div>
    <div class="stat-row adm-kpis">
      ${admTile(money(gmv), 'GMV', 'Valor dos itens vendidos, sem frete')}
      ${admTile(orders.length, 'Pedidos', orders.length ? 'Ticket médio '+money(gmv/orders.length) : 'Nenhum no período')}
      ${admTile(money(fees), 'Receita de comissão', (STORE.settings.feeRate*100).toLocaleString('pt-BR')+'% sobre o item')}
      ${admTile(live.length, 'Anúncios ativos', newListings+' publicado'+(newListings===1?'':'s')+' no período')}
      ${admTile(people.length, 'Usuários', newUsers+' novo'+(newUsers===1?'':'s')+' no período')}
      ${admTile(money(admSum(held, admPaid)), 'Em custódia', held.length+' pedido'+(held.length===1?'':'s')+' ainda não liberado'+(held.length===1?'':'s'))}
    </div>

    <div class="adm-cols">
      <div class="card card-pad">
        <div class="adm-card-head"><h3>GMV por semana</h3><span>últimas 10 semanas</span></div>
        ${admWeeklyChart(10)}
      </div>
      <div class="card card-pad">
        <div class="adm-card-head"><h3>Precisa de atenção</h3><span>${queue.length ? admSum(queue,x=>x.n)+' itens' : 'fila vazia'}</span></div>
        ${queue.length ? `<ul class="adm-queue">${queue.map(x=>`<li><a href="${x.href}"><b class="mono adm-q-${x.tone}">${x.n}</b><span>${x.label}</span>${icon('chevronRight')}</a></li>`).join('')}</ul>`
          : `<p style="font-size:13.5px;color:var(--color-ink-muted)">Nada pendente: sem disputas, denúncias ou entregas com problema.</p>`}
      </div>
    </div>

    <div class="adm-card-head" style="margin-top:30px"><h3>Pedidos mais recentes</h3><a href="#/admin/pedidos" class="adm-more">Ver todos ${icon('arrowRight')}</a></div>
    ${admOrdersTable(recent)}
  `);
}

/* ============================================================
   ADMIN: PEDIDOS
   ============================================================ */
function admOrdersTable(list){
  return admTable(
    [{label:'Pedido'},{label:'Data'},{label:'Item'},{label:'Comprador'},{label:'Vendedor'},{label:'Total pago',num:1},{label:'Comissão',num:1},{label:'Status'}],
    list.map(o=>{
      const p = productById(o.productId), b = sellerById(o.buyerId), s = sellerById(o.sellerId);
      return `<tr data-nav="#/admin/pedidos/${o.id}" tabindex="0" role="link" aria-label="Abrir pedido ${o.id}">
        <td class="mono"><b>${o.id}</b></td>
        <td class="nowrap">${fmtDate(o.date)}</td>
        <td>${p ? escapeHtml(p.brand+' '+p.model) : 'Anúncio removido'}</td>
        <td>${b?escapeHtml(b.name):'—'}</td>
        <td>${s?escapeHtml(s.name):'—'}</td>
        <td class="num mono">${money(admPaid(o))}</td>
        <td class="num mono">${money(admFee(o))}</td>
        <td>${orderPill(o)}</td>
      </tr>`;
    }), 'Nenhum pedido com esses filtros.');
}
function viewAdminOrders(params){
  const status = params.get('status')||'', q = params.get('q')||'';
  const all = STORE.orders.slice().sort((a,b)=> b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  const groups = {
    aberto: o=>ADM_OPEN.includes(o.orderStatus) && o.orderStatus!=='protecao',
    protecao: o=>o.orderStatus==='protecao',
    problema: o=>ADM_ISSUE.includes(o.orderStatus),
    concluido: o=>o.orderStatus==='concluido',
    reembolsado: o=>o.orderStatus==='reembolsado',
  };
  const cnt = k => all.filter(groups[k]).length;
  const list = all.filter(o=> (!status || (groups[status] && groups[status](o))))
    .filter(o=>{ const p=productById(o.productId), b=sellerById(o.buyerId), s=sellerById(o.sellerId);
      return admMatch(q, o.id, o.trackingCode, p&&p.brand+' '+p.model, b&&b.name, s&&s.name, o.addressCity); });
  return adminShell('pedidos','Pedidos', `
    <div class="adm-filters">
      ${admChips('#/admin/pedidos', params, 'status', [['','Todos',all.length],['aberto','Em andamento',cnt('aberto')],['protecao','Em proteção',cnt('protecao')],['problema','Disputa ou problema',cnt('problema')],['concluido','Concluídos',cnt('concluido')],['reembolsado','Reembolsados',cnt('reembolsado')]])}
      ${admSearch('#/admin/pedidos', params, 'Buscar por pedido, pessoa, item ou rastreio')}
    </div>
    <p class="adm-count"><b class="mono">${list.length}</b> pedido${list.length===1?'':'s'} · <b class="mono">${money(admSum(list, admPaid))}</b> pagos · <b class="mono">${money(admSum(list.filter(admCounts), admFee))}</b> de comissão</p>
    ${admOrdersTable(list)}
  `);
}
function viewAdminOrder(id){
  const o = STORE.orders.find(x=>x.id===id);
  if(!o) return adminShell('pedidos','Pedido não encontrado', emptyState('box','Pedido não encontrado','Confira o número e tente de novo.', `<a href="#/admin/pedidos" class="btn btn-primary">Ver todos os pedidos</a>`));
  const p = productById(o.productId), b = sellerById(o.buyerId), s = sellerById(o.sellerId);
  const fee = admFee(o), rate = o.feeRate!=null ? o.feeRate : STORE.settings.feeRate;
  const deliveryLabel = o.deliveryMethod==='correios' ? 'Correios' : o.deliveryMethod==='local' ? (o.localType==='retirada'?'Retirada presencial':'Entrega local combinada') : 'Ainda não definida pelo vendedor';
  const payoutState = o.orderStatus==='concluido' ? 'Liberado ao vendedor em '+fmtDate(o.paymentReleasedAt)
    : o.orderStatus==='reembolsado' ? 'Devolvido ao comprador em '+fmtDate(o.refundedAt)
    : o.orderStatus==='em_disputa' ? 'Bloqueado pela disputa'
    : o.orderStatus==='protecao' ? 'Em custódia até '+new Date(o.protectionDeadline).toLocaleString('pt-BR',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'})
    : 'Em custódia até a entrega';
  const row = (l,v) => `<div class="spec-row"><span class="spec-label">${l}</span><span class="spec-value">${v}</span></div>`;
  const canRelease = ['entregue','protecao','em_disputa'].includes(o.orderStatus);
  const canRefund = ['em_disputa','problema_entrega'].includes(o.orderStatus);
  const notes = o.adminNotes||[];
  const events = [
    {at:o.date, label:'Compra confirmada', sub:o.payment},
    ...(o.trackingHistory||[]).map(e=>({at:e.at, label:TRACKING_STATUS_LABEL[e.status]||e.status, sub:e.rawStatus})),
    o.dispute && {at:o.dispute.openedAt, label:'Disputa aberta pelo comprador', sub:o.dispute.reason},
    o.paymentReleasedAt && {at:o.paymentReleasedAt, label:'Pagamento liberado ao vendedor', sub:{confirmado_comprador:'Comprador confirmou o recebimento', liberacao_automatica:'Liberação automática após 48h', decisao_admin:'Decisão do administrador'}[o.paymentReleaseReason]||''},
    o.refundedAt && {at:o.refundedAt, label:'Comprador reembolsado', sub:'Decisão do administrador'},
  ].filter(Boolean).sort((x,y)=> new Date(x.at)-new Date(y.at));
  const when = t => String(t).length<=10 ? fmtDate(t) : new Date(t).toLocaleString('pt-BR',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'});

  return adminShell('pedidos', 'Pedido '+o.id, `
    <div class="adm-detail">
      <div>
        <div class="card card-pad">
          <div class="adm-order-head">
            ${admItemCell(p)}
            <div style="text-align:right">${orderPill(o)}<div style="font-size:12px;color:var(--color-ink-muted);margin-top:6px">${fmtDate(o.date)}</div></div>
          </div>
          ${o.orderStatus==='em_disputa' || o.orderStatus==='reembolsado' ? '' : trackerHtml(o)}
          ${p ? `<a href="#/produto/${p.id}" class="adm-more" style="margin-top:14px">Ver anúncio ${icon('arrowRight')}</a>` : ''}
        </div>

        ${o.dispute ? `<div class="card card-pad adm-alert">
          <div class="adm-card-head"><h3>Disputa ${o.dispute.status==='aberta'?'aberta':'encerrada'}</h3><span>${when(o.dispute.openedAt)}</span></div>
          <p><b>${escapeHtml(o.dispute.reason)}</b></p>
          ${o.dispute.text ? `<p style="margin-top:6px;color:var(--color-ink-muted)">“${escapeHtml(o.dispute.text)}”</p>` : ''}
          ${o.dispute.resolution ? `<p style="margin-top:10px">Decisão: <b>${o.dispute.resolution==='reembolsado'?'reembolso ao comprador':'pagamento liberado ao vendedor'}</b>${o.dispute.note?' · '+escapeHtml(o.dispute.note):''}</p>` : ''}
        </div>` : ''}
        ${o.orderStatus==='problema_entrega' ? `<div class="card card-pad adm-alert"><div class="adm-card-head"><h3>Problema na entrega</h3></div><p>${escapeHtml(o.trackingRaw||'A transportadora reportou uma falha na entrega.')}</p></div>` : ''}

        ${canRelease || canRefund ? `<div class="card card-pad" style="margin-top:14px">
          <div class="adm-card-head"><h3>Ações do administrador</h3></div>
          <p style="font-size:13px;color:var(--color-ink-muted);margin-bottom:14px">Cada ação fica registrada na auditoria com seu usuário e o horário.</p>
          <div style="display:flex;gap:10px;flex-wrap:wrap">
            ${canRelease ? `<button class="btn btn-primary btn-sm" data-action="admin-order-release" data-id="${o.id}">Liberar ${money(admPayout(o))} ao vendedor</button>` : ''}
            ${canRefund ? `<button class="btn btn-danger-outline btn-sm" data-action="admin-order-refund" data-id="${o.id}">Reembolsar ${money(admPaid(o))} ao comprador</button>` : ''}
          </div>
        </div>` : ''}

        <div class="card card-pad" style="margin-top:14px">
          <div class="adm-card-head"><h3>Histórico</h3></div>
          <ol class="adm-events">${events.map(e=>`<li><span class="mono">${when(e.at)}</span><div><b>${e.label}</b>${e.sub?`<small>${escapeHtml(e.sub)}</small>`:''}</div></li>`).join('')}</ol>
        </div>

        <div class="card card-pad" style="margin-top:14px">
          <div class="adm-card-head"><h3>Notas internas</h3><span>visíveis só para administradores</span></div>
          ${notes.length ? `<ul class="adm-notes">${notes.map(n=>`<li><small class="mono">${when(n.at)} · ${escapeHtml((sellerById(n.adminId)||{}).name||'Admin')}</small><p>${escapeHtml(n.text)}</p></li>`).join('')}</ul>` : ''}
          <form data-form="admin-order-note" data-id="${o.id}" style="display:flex;gap:8px;flex-wrap:wrap">
            <input class="input" id="adm-note" name="note" type="text" placeholder="Escreva uma nota sobre este pedido" aria-label="Nota interna" style="flex:1;min-width:200px" required>
            <button class="btn btn-outline btn-sm" type="submit">Salvar nota</button>
          </form>
        </div>
      </div>

      <aside>
        <div class="card adm-side-card">
          <h4>Valores</h4>
          ${row('Item', money(o.price))}
          ${row('Frete', o.freight?money(o.freight):'Grátis')}
          ${row('<b>Total pago</b>', '<b>'+money(admPaid(o))+'</b>')}
          ${row('Comissão ('+(rate*100).toLocaleString('pt-BR')+'%)', '− '+money(fee))}
          ${row('Repasse ao vendedor', money(admPayout(o)))}
          ${row('Situação do repasse', `<span style="font-family:var(--font-body)">${payoutState}</span>`)}
          ${row('Pagamento', `<span style="font-family:var(--font-body)">${o.payment}</span>`)}
        </div>
        <div class="card adm-side-card">
          <h4>Comprador</h4>
          <a href="#/admin/usuarios/${o.buyerId}" class="adm-person">${admUserCell(b, b?escapeHtml(b.email||''):'')}${icon('chevronRight')}</a>
          <h4>Vendedor</h4>
          <a href="#/admin/usuarios/${o.sellerId}" class="adm-person">${admUserCell(s, s?escapeHtml(s.email||''):'')}${icon('chevronRight')}</a>
        </div>
        <div class="card adm-side-card">
          <h4>Entrega</h4>
          ${row('Modalidade', `<span style="font-family:var(--font-body)">${deliveryLabel}</span>`)}
          ${o.trackingCode ? row('Rastreio', escapeHtml(o.trackingCode)) : ''}
          ${row('Endereço', `<span style="font-family:var(--font-body)">${escapeHtml(orderAddressFull(o))}</span>`)}
        </div>
      </aside>
    </div>
  `, [{href:'#/admin',label:'Admin'},{href:'#/admin/pedidos',label:'Pedidos'},{label:o.id}]);
}

/* ============================================================
   ADMIN: ANÚNCIOS
   ============================================================ */
function viewAdminListings(params){
  const status = params.get('status')||'', cat = params.get('cat')||'', cond = params.get('cond')||'', q = params.get('q')||'';
  const minAge = Number(params.get('idade')||0);
  const all = STORE.products;
  const published = all.filter(p=>p.status!=='rascunho');
  const live = all.filter(p=>p.status==='ativo');
  const sold = all.filter(p=>p.status==='vendido');
  const liveAges = live.map(admListedDays), soldAges = sold.map(admListedDays);
  const newLive = live.filter(admIsNew).length;
  const cntS = s => all.filter(p=>p.status===s).length;
  const buckets = [['Até 7 dias',0,7],['8 a 15 dias',8,15],['16 a 30 dias',16,30],['31 a 60 dias',31,60],['Mais de 60 dias',61,1e9]]
    .map(([label,a,b])=>({label, n:liveAges.filter(d=>d>=a && d<=b).length}));
  const sellThrough = admPct(sold.length, sold.length + live.length + cntS('pausado'));

  const list = all.filter(p=> (!status || p.status===status) && (!cat || p.category===cat)
      && (!cond || (cond==='novo') === admIsNew(p)) && (!minAge || (p.status==='ativo' && admListedDays(p)>minAge)))
    .filter(p=>{ const s=sellerById(p.sellerId); return admMatch(q, p.id, p.brand, p.model, p.type, s&&s.name); })
    .sort((a,b)=> admListedDays(b)-admListedDays(a));

  return adminShell('anuncios','Anúncios', `
    <div class="stat-row adm-kpis">
      ${admTile(live.length, 'Ativos', money(admSum(live,p=>p.price))+' em vitrine')}
      ${admTile(cntS('pausado'), 'Pausados')}
      ${admTile(cntS('rascunho'), 'Rascunhos')}
      ${admTile(sold.length, 'Vendidos', 'Taxa de venda '+sellThrough+'%')}
      ${admTile(admMedian(liveAges)+' d', 'Mediana anunciado', 'Entre os anúncios ativos')}
      ${admTile(admMedian(soldAges)+' d', 'Mediana até vender', 'Da publicação até a compra')}
    </div>
    <div class="adm-cols">
      <div class="card card-pad">
        <div class="adm-card-head"><h3>Há quanto tempo estão anunciados</h3><span>${live.length} ativos</span></div>
        ${admHBars(buckets)}
      </div>
      <div class="card card-pad">
        <div class="adm-card-head"><h3>Novos e usados</h3><span>anúncios ativos</span></div>
        ${admMeter(newLive, live.length, 'Novos', 'Usados')}
        <div class="adm-card-head" style="margin-top:22px"><h3>Por categoria</h3><span>anúncios ativos</span></div>
        ${admHBars(['taco','bola','sapato'].map(c=>({label:ADM_CAT_LABEL[c], n:live.filter(p=>p.category===c).length})))}
      </div>
    </div>

    <div class="adm-filters" style="margin-top:30px">
      ${admChips('#/admin/anuncios', params, 'status', [['','Todos',all.length],['ativo','Ativos',cntS('ativo')],['pausado','Pausados',cntS('pausado')],['rascunho','Rascunhos',cntS('rascunho')],['vendido','Vendidos',cntS('vendido')],['cancelado','Removidos',cntS('cancelado')]])}
      ${admSearch('#/admin/anuncios', params, 'Buscar por marca, modelo, código ou vendedor')}
    </div>
    <div class="adm-filters">
      ${admChips('#/admin/anuncios', params, 'cat', [['','Todas as categorias'],['taco','Tacos'],['bola','Bolas'],['sapato','Sapatos']])}
      ${admChips('#/admin/anuncios', params, 'cond', [['','Novos e usados'],['novo','Só novos',published.filter(admIsNew).length],['usado','Só usados',published.filter(p=>!admIsNew(p)).length]])}
      ${admChips('#/admin/anuncios', params, 'idade', [['','Qualquer idade'],['30','Ativos há mais de 30 dias'],['60','Há mais de 60 dias']])}
    </div>
    <p class="adm-count"><b class="mono">${list.length}</b> anúncio${list.length===1?'':'s'} · <b class="mono">${money(admSum(list,p=>p.price))}</b> em preço pedido</p>
    ${admTable(
      [{label:'Anúncio'},{label:'Vendedor'},{label:'Condição'},{label:'Preço',num:1},{label:'Status'},{label:'Dias anunciado',num:1},{label:'Ações'}],
      list.map(p=>{
        const s = sellerById(p.sellerId), d = admListedDays(p);
        return `<tr>
          <td><a href="#/produto/${p.id}">${admItemCell(p)}</a></td>
          <td><a href="#/admin/usuarios/${p.sellerId}">${s?escapeHtml(s.name):'—'}</a></td>
          <td><span class="pill ${admIsNew(p)?'pill-active':'pill-neutral'}">${admIsNew(p)?'Novo':'Usado'}</span><small class="adm-cellsub">${escapeHtml(p.condition||'')}</small></td>
          <td class="num mono">${money(p.price)}</td>
          <td>${admListingPill(p)}</td>
          <td class="num mono">${p.status==='rascunho'?'—':d}<small class="adm-cellsub">${p.status==='vendido'?'até vender · ':''}desde ${new Date(p.createdAt).toLocaleDateString('pt-BR',{day:'2-digit',month:'short'})}</small></td>
          <td class="adm-actions">
            ${p.status==='ativo' ? `<button class="btn btn-ghost btn-xs" data-action="admin-listing-status" data-id="${p.id}" data-status="pausado">Pausar</button>` : ''}
            ${p.status==='pausado' ? `<button class="btn btn-ghost btn-xs" data-action="admin-listing-status" data-id="${p.id}" data-status="ativo">Reativar</button>` : ''}
            ${p.status==='ativo' || p.status==='pausado' ? `<button class="btn btn-ghost btn-xs adm-danger" data-action="admin-listing-remove" data-id="${p.id}">Remover</button>` : ''}
          </td>
        </tr>`;
      }), 'Nenhum anúncio com esses filtros.')}
  `);
}

/* ============================================================
   ADMIN: USUÁRIOS
   ============================================================ */
function viewAdminUsers(params){
  const f = params.get('f')||'', q = params.get('q')||'';
  const people = admPeople().map(u=>({u, st:admUserStats(u)}));
  const cut30 = Date.now()-30*ADM_DAY;
  const tests = {
    vendedores: x=>x.st.listings.length>0,
    compradores: x=>x.st.buys.length>0,
    verificados: x=>x.u.verified,
    novos: x=>new Date(x.u.joined).getTime()>=cut30,
    suspensos: x=>x.u.status==='suspenso',
    inativos: x=>!x.st.listings.length && !x.st.buys.length,
  };
  const cnt = k => people.filter(tests[k]).length;
  const list = people.filter(x=> !f || (tests[f] && tests[f](x)))
    .filter(x=> admMatch(q, x.u.name, x.u.email, x.u.city, x.u.state, x.u.id))
    .sort((a,b)=> b.u.joined.localeCompare(a.u.joined));
  return adminShell('usuarios','Usuários', `
    <div class="stat-row adm-kpis">
      ${admTile(people.length, 'Cadastrados', cnt('novos')+' nos últimos 30 dias')}
      ${admTile(cnt('vendedores'), 'Vendedores', 'Com ao menos um anúncio')}
      ${admTile(cnt('compradores'), 'Compradores', 'Com ao menos uma compra')}
      ${admTile(cnt('verificados'), 'Verificados', admPct(cnt('verificados'), people.length)+'% da base')}
      ${admTile(cnt('inativos'), 'Sem atividade', 'Nunca anunciaram nem compraram')}
      ${admTile(cnt('suspensos'), 'Suspensos')}
    </div>
    <div class="adm-filters">
      ${admChips('#/admin/usuarios', params, 'f', [['','Todos',people.length],['vendedores','Vendedores',cnt('vendedores')],['compradores','Compradores',cnt('compradores')],['verificados','Verificados',cnt('verificados')],['novos','Novos em 30 dias',cnt('novos')],['inativos','Sem atividade',cnt('inativos')],['suspensos','Suspensos',cnt('suspensos')]])}
      ${admSearch('#/admin/usuarios', params, 'Buscar por nome, e-mail ou cidade')}
    </div>
    <p class="adm-count"><b class="mono">${list.length}</b> usuário${list.length===1?'':'s'}</p>
    ${admTable(
      [{label:'Usuário'},{label:'Local'},{label:'Cadastro'},{label:'Anúncios ativos',num:1},{label:'Vendas',num:1},{label:'Compras',num:1},{label:'Situação'}],
      list.map(({u,st})=>`<tr data-nav="#/admin/usuarios/${u.id}" tabindex="0" role="link" aria-label="Abrir ${escapeHtml(u.name)}">
        <td>${admUserCell(u, escapeHtml(u.email||''))}</td>
        <td class="nowrap">${escapeHtml(u.city)}, ${u.state}</td>
        <td class="nowrap">${fmtDate(u.joined)}</td>
        <td class="num mono">${st.active}</td>
        <td class="num mono">${st.sales.length}<small class="adm-cellsub">${money(st.soldValue)}</small></td>
        <td class="num mono">${st.buys.length}<small class="adm-cellsub">${money(st.boughtValue)}</small></td>
        <td>${admUserStatusPill(u)}${u.verified?' <span class="pill pill-neutral">Verificado</span>':''}</td>
      </tr>`), 'Nenhum usuário com esses filtros.')}
  `);
}
function viewAdminUser(id){
  const u = STORE.users.find(x=>x.id===id);
  if(!u) return adminShell('usuarios','Usuário não encontrado', emptyState('user','Usuário não encontrado','Esse cadastro não existe.', `<a href="#/admin/usuarios" class="btn btn-primary">Ver todos os usuários</a>`));
  const st = admUserStats(u);
  const orders = STORE.orders.filter(o=>o.buyerId===u.id || o.sellerId===u.id).sort((a,b)=>b.date.localeCompare(a.date));
  const reports = STORE.reports.filter(r=>{ const p=productById(r.productId); return p && p.sellerId===u.id; });
  const row = (l,v) => `<div class="spec-row"><span class="spec-label">${l}</span><span class="spec-value" style="font-family:var(--font-body)">${v}</span></div>`;
  return adminShell('usuarios', escapeHtml(u.name), `
    <div class="adm-detail">
      <div>
        <div class="stat-row adm-kpis pair">
          ${admTile(st.active, 'Anúncios ativos', st.listings.length+' no total')}
          ${admTile(st.sales.length, 'Vendas', money(st.soldValue))}
          ${admTile(st.buys.length, 'Compras', money(st.boughtValue))}
          ${admTile(reports.length, 'Denúncias recebidas')}
        </div>
        <div class="adm-card-head"><h3>Pedidos</h3><span>${orders.length} como comprador ou vendedor</span></div>
        ${admTable([{label:'Pedido'},{label:'Data'},{label:'Papel'},{label:'Item'},{label:'Total pago',num:1},{label:'Status'}],
          orders.map(o=>{ const p=productById(o.productId); return `<tr data-nav="#/admin/pedidos/${o.id}" tabindex="0" role="link">
            <td class="mono"><b>${o.id}</b></td><td class="nowrap">${fmtDate(o.date)}</td><td>${o.sellerId===u.id?'Vendedor':'Comprador'}</td>
            <td>${p?escapeHtml(p.brand+' '+p.model):'Anúncio removido'}</td><td class="num mono">${money(admPaid(o))}</td><td>${orderPill(o)}</td></tr>`; }),
          'Este usuário ainda não comprou nem vendeu.')}
        <div class="adm-card-head" style="margin-top:26px"><h3>Anúncios</h3><span>${st.listings.length} no total</span></div>
        ${admTable([{label:'Anúncio'},{label:'Preço',num:1},{label:'Status'},{label:'Dias anunciado',num:1}],
          st.listings.map(p=>`<tr><td><a href="#/produto/${p.id}">${admItemCell(p)}</a></td><td class="num mono">${money(p.price)}</td><td>${admListingPill(p)}</td><td class="num mono">${p.status==='rascunho'?'—':admListedDays(p)}</td></tr>`),
          'Este usuário nunca anunciou.')}
      </div>
      <aside>
        <div class="card adm-side-card">
          <div style="display:flex;gap:12px;align-items:center;padding:4px 20px 16px">
            <span class="avatar-circle lg" style="background:${u.color}">${u.initials}</span>
            <div><div style="font-weight:700">${escapeHtml(u.name)}</div><div style="margin-top:4px">${admUserStatusPill(u)}${u.verified?' <span class="pill pill-neutral">Verificado</span>':''}</div></div>
          </div>
          ${row('E-mail', escapeHtml(u.email||'—'))}
          ${row('Local', escapeHtml(u.city)+', '+u.state)}
          ${row('Cadastro', fmtDate(u.joined))}
          ${row('Avaliação', u.ratingCount ? u.rating.toFixed(1)+' ('+u.ratingCount+')' : 'Sem avaliações')}
          ${u.status==='suspenso' ? row('Motivo da suspensão', escapeHtml(u.suspendedReason||'—')) : ''}
        </div>
        ${u.role==='admin' ? '' : `<div class="card adm-side-card" style="padding:20px">
          <h4 style="padding:0 0 12px">Ações</h4>
          <div style="display:flex;flex-direction:column;gap:8px">
            <button class="btn btn-outline btn-sm" data-action="admin-user-verify" data-id="${u.id}">${u.verified?'Remover verificação':'Marcar como verificado'}</button>
            ${u.status==='suspenso'
              ? `<button class="btn btn-primary btn-sm" data-action="admin-user-reactivate" data-id="${u.id}">Reativar conta</button>`
              : `<button class="btn btn-danger-outline btn-sm" data-action="admin-user-suspend" data-id="${u.id}">Suspender conta</button>`}
            <a class="btn btn-ghost btn-sm" href="#/loja/${u.id}">Ver perfil público</a>
          </div>
          <p style="font-size:12px;color:var(--color-ink-faint);margin-top:12px">Suspender bloqueia o login e pausa os anúncios ativos da conta.</p>
        </div>`}
      </aside>
    </div>
  `, [{href:'#/admin',label:'Admin'},{href:'#/admin/usuarios',label:'Usuários'},{label:escapeHtml(u.name)}]);
}

/* ============================================================
   ADMIN: MODERAÇÃO
   ============================================================ */
function viewAdminModeration(){
  const issues = admOpenDisputes().sort((a,b)=>a.date.localeCompare(b.date));
  const open = admOpenReports(), closed = STORE.reports.filter(r=>r.status!=='aberta');
  const unanswered = admUnanswered();
  const reportCard = (r, done) => {
    const p = productById(r.productId), rep = sellerById(r.reporterId), s = p && sellerById(p.sellerId);
    return `<div class="card card-pad adm-report">
      <div class="adm-report-top">
        ${p ? `<a href="#/produto/${p.id}">${admItemCell(p)}</a>` : admItemCell(null)}
        <span class="pill ${done?'pill-neutral':'pill-paused'}">${done ? (r.resolution==='anuncio_removido'?'Anúncio removido':'Arquivada') : 'Aberta'}</span>
      </div>
      <p><b>${escapeHtml(r.reason)}</b> · <span style="color:var(--color-ink-muted)">${r.id} · ${timeAgo(r.date)}</span></p>
      <p style="color:var(--color-ink-muted);margin-top:4px">“${escapeHtml(r.text)}”</p>
      <p style="font-size:12.5px;color:var(--color-ink-muted);margin-top:8px">Denunciado por ${rep?escapeHtml(rep.name):'—'}${s?` · vendedor <a href="#/admin/usuarios/${s.id}" style="text-decoration:underline">${escapeHtml(s.name)}</a>`:''}</p>
      ${done ? '' : `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px">
        <button class="btn btn-danger-outline btn-sm" data-action="admin-report-resolve" data-id="${r.id}" data-outcome="anuncio_removido">Remover anúncio</button>
        <button class="btn btn-ghost btn-sm" data-action="admin-report-resolve" data-id="${r.id}" data-outcome="arquivada">Arquivar sem ação</button>
      </div>`}
    </div>`;
  };
  return adminShell('moderacao','Moderação', `
    <div class="adm-card-head"><h3>Disputas e entregas com problema</h3><span>${issues.length} em aberto</span></div>
    ${issues.length ? admTable([{label:'Pedido'},{label:'Aberto há'},{label:'Motivo'},{label:'Comprador'},{label:'Vendedor'},{label:'Valor em jogo',num:1},{label:'Status'}],
      issues.map(o=>{ const b=sellerById(o.buyerId), s=sellerById(o.sellerId);
        const since = o.dispute ? o.dispute.openedAt : ((o.trackingHistory||[]).slice(-1)[0]||{}).at || o.date;
        return `<tr data-nav="#/admin/pedidos/${o.id}" tabindex="0" role="link"><td class="mono"><b>${o.id}</b></td><td class="nowrap">${admDays(since,new Date())} dias</td>
          <td>${escapeHtml(o.dispute ? o.dispute.reason : (o.trackingRaw||'Falha na entrega'))}</td><td>${b?escapeHtml(b.name):'—'}</td><td>${s?escapeHtml(s.name):'—'}</td>
          <td class="num mono">${money(admPaid(o))}</td><td>${orderPill(o)}</td></tr>`; }))
      : `<p class="adm-nothing">Nenhuma disputa ou entrega com problema em aberto.</p>`}

    <div class="adm-card-head" style="margin-top:30px"><h3>Denúncias de anúncios</h3><span>${open.length} em aberto</span></div>
    ${open.length ? `<div class="adm-report-grid">${open.map(r=>reportCard(r,false)).join('')}</div>` : `<p class="adm-nothing">Nenhuma denúncia aguardando análise.</p>`}

    <div class="adm-card-head" style="margin-top:30px"><h3>Perguntas sem resposta</h3><span>${unanswered.length} no total</span></div>
    ${unanswered.length ? admTable([{label:'Anúncio'},{label:'Pergunta'},{label:'Vendedor'},{label:'Esperando há',num:1}],
      unanswered.map(({q,p,days})=>{ const s=sellerById(p.sellerId); return `<tr><td><a href="#/produto/${p.id}">${admItemCell(p)}</a></td><td>${escapeHtml(q.text)}<small class="adm-cellsub">${escapeHtml(q.buyer)}</small></td>
        <td><a href="#/admin/usuarios/${p.sellerId}">${s?escapeHtml(s.name):'—'}</a></td><td class="num mono">${days} d</td></tr>`; }))
      : `<p class="adm-nothing">Todas as perguntas foram respondidas.</p>`}

    ${closed.length ? `<div class="adm-card-head" style="margin-top:30px"><h3>Denúncias encerradas</h3><span>${closed.length}</span></div>
      <div class="adm-report-grid">${closed.map(r=>reportCard(r,true)).join('')}</div>` : ''}
  `);
}

/* ============================================================
   ADMIN: FINANCEIRO
   ============================================================ */
function viewAdminFinance(){
  const orders = STORE.orders.slice().sort((a,b)=>b.date.localeCompare(a.date));
  const valid = orders.filter(admCounts), held = orders.filter(admHeld);
  const done = orders.filter(o=>o.orderStatus==='concluido'), refunded = orders.filter(o=>o.orderStatus==='reembolsado');
  const bySeller = {};
  valid.forEach(o=>{ const k=o.sellerId; bySeller[k] = bySeller[k] || {n:0, gmv:0, fee:0, paid:0, held:0};
    bySeller[k].n++; bySeller[k].gmv+=o.price; bySeller[k].fee+=admFee(o);
    if(o.orderStatus==='concluido') bySeller[k].paid+=admPayout(o); else bySeller[k].held+=admPayout(o); });
  const state = o => o.orderStatus==='concluido' ? '<span class="pill pill-sold">Liberado</span>' : o.orderStatus==='reembolsado' ? '<span class="pill pill-cancelled">Reembolsado</span>'
    : o.orderStatus==='em_disputa' ? '<span class="pill pill-cancelled">Bloqueado</span>' : '<span class="pill pill-paused">Em custódia</span>';
  return adminShell('financeiro','Financeiro', `
    <div class="stat-row adm-kpis">
      ${admTile(money(admSum(valid,o=>o.price)), 'GMV', valid.length+' pedidos, sem frete')}
      ${admTile(money(admSum(valid, admFee)), 'Comissão', 'Receita da plataforma')}
      ${admTile(money(admSum(valid,o=>o.freight)), 'Frete cobrado', 'Repassado ao vendedor')}
      ${admTile(money(admSum(held, admPaid)), 'Em custódia', held.length+' pedido'+(held.length===1?'':'s'))}
      ${admTile(money(admSum(done, admPayout)), 'Repassado', done.length+' pedido'+(done.length===1?'':'s')+' liberado'+(done.length===1?'':'s'))}
      ${admTile(money(admSum(refunded, admPaid)), 'Reembolsado', refunded.length+' pedido'+(refunded.length===1?'':'s'))}
    </div>
    <div class="card card-pad" style="margin-bottom:26px">
      <div class="adm-card-head"><h3>Comissão da plataforma</h3><span>valor de exemplo neste protótipo</span></div>
      <form data-form="admin-fee" class="adm-fee">
        <label for="adm-fee">Percentual sobre o preço do item</label>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <input class="input mono" id="adm-fee" name="fee" type="number" min="0" max="30" step="0.5" value="${(STORE.settings.feeRate*100)}" style="width:110px" required>
          <span>%</span>
          <button class="btn btn-outline btn-sm" type="submit">Salvar</button>
        </div>
        <p>Vale para pedidos novos. Pedidos já feitos mantêm o percentual do momento da compra.</p>
      </form>
    </div>
    <div class="adm-card-head"><h3>Repasses por vendedor</h3></div>
    ${admTable([{label:'Vendedor'},{label:'Pedidos',num:1},{label:'GMV',num:1},{label:'Comissão',num:1},{label:'Já repassado',num:1},{label:'A repassar',num:1}],
      Object.keys(bySeller).sort((a,b)=>bySeller[b].gmv-bySeller[a].gmv).map(k=>{ const s=sellerById(k), v=bySeller[k];
        return `<tr data-nav="#/admin/usuarios/${k}" tabindex="0" role="link"><td>${admUserCell(s)}</td><td class="num mono">${v.n}</td><td class="num mono">${money(v.gmv)}</td><td class="num mono">${money(v.fee)}</td><td class="num mono">${money(v.paid)}</td><td class="num mono">${money(v.held)}</td></tr>`; }))}
    <div class="adm-card-head" style="margin-top:26px"><h3>Repasses por pedido</h3></div>
    ${admTable([{label:'Pedido'},{label:'Data'},{label:'Vendedor'},{label:'Item',num:1},{label:'Frete',num:1},{label:'Comissão',num:1},{label:'Repasse',num:1},{label:'Situação'}],
      orders.map(o=>{ const s=sellerById(o.sellerId); return `<tr data-nav="#/admin/pedidos/${o.id}" tabindex="0" role="link"><td class="mono"><b>${o.id}</b></td><td class="nowrap">${fmtDate(o.date)}</td><td>${s?escapeHtml(s.name):'—'}</td>
        <td class="num mono">${money(o.price)}</td><td class="num mono">${money(o.freight)}</td><td class="num mono">${money(admFee(o))}</td><td class="num mono">${money(admPayout(o))}</td><td>${state(o)}</td></tr>`; }))}
  `);
}

/* ============================================================
   ADMIN: AUDITORIA
   ============================================================ */
function viewAdminAudit(){
  const log = STORE.adminLog;
  const target = e => e.targetType==='pedido' ? `<a href="#/admin/pedidos/${e.targetId}" style="text-decoration:underline">${e.targetId}</a>`
    : e.targetType==='usuario' ? `<a href="#/admin/usuarios/${e.targetId}" style="text-decoration:underline">${escapeHtml((sellerById(e.targetId)||{}).name||e.targetId)}</a>`
    : e.targetType==='anuncio' ? (()=>{ const p=productById(e.targetId); return p ? `<a href="#/produto/${p.id}" style="text-decoration:underline">${escapeHtml(p.brand+' '+p.model)}</a>` : e.targetId; })()
    : escapeHtml(e.targetId||'');
  return adminShell('auditoria','Auditoria', `
    <p class="adm-lede" style="margin-bottom:18px">Toda ação feita no painel fica registrada aqui, com quem fez e quando. O registro não pode ser editado.</p>
    ${admTable([{label:'Quando'},{label:'Administrador'},{label:'Ação'},{label:'Alvo'},{label:'Detalhe'}],
      log.map(e=>`<tr><td class="mono nowrap">${new Date(e.at).toLocaleString('pt-BR',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'})}</td>
        <td>${escapeHtml((sellerById(e.adminId)||{}).name||e.adminId)}</td><td><b>${ADM_LOG_LABEL[e.action]||e.action}</b></td><td>${target(e)}</td><td>${escapeHtml(e.detail)}</td></tr>`),
      'Nenhuma ação registrada ainda. Pause um anúncio ou decida uma disputa e ela aparece aqui.')}
  `);
}

/* ============================================================
   ADMIN: ações e formulários
   ============================================================ */
function admGuard(){ if(!isAdmin()){ toast('Ação restrita a administradores.'); return false; } return true; }
function admRemoveListing(p, reason){
  p.status = 'cancelado'; p.removedByAdmin = true; p.removedReason = reason; p.removedAt = new Date().toISOString();
}
Object.assign(ACTIONS, {
  'admin-listing-status'(el){
    if(!admGuard()) return;
    const p = productById(el.dataset.id); if(!p) return;
    p.status = el.dataset.status;
    admLog(p.status==='ativo'?'anuncio.reativar':'anuncio.pausar', 'anuncio', p.id, p.brand+' '+p.model);
    saveState(); toast(p.status==='ativo'?'Anúncio reativado.':'Anúncio pausado.'); render();
  },
  'admin-listing-remove'(el){
    if(!admGuard()) return;
    const p = productById(el.dataset.id); if(!p) return;
    openModal(`<h3 style="font-size:20px;margin-bottom:6px;padding-right:30px">Remover anúncio</h3>
      <p style="font-size:14px;color:var(--color-ink-muted);margin-bottom:16px">${escapeHtml(p.brand+' '+p.model)} sai da vitrine e o vendedor é avisado do motivo.</p>
      <form data-form="admin-remove-listing" data-id="${p.id}">
        <div class="field"><label for="adm-reason">Motivo</label><select class="input" id="adm-reason" name="reason">${ADM_REMOVE_REASONS.map(r=>`<option>${r}</option>`).join('')}</select></div>
        <div style="display:flex;gap:10px;justify-content:flex-end"><button type="button" class="btn btn-ghost btn-sm" data-action="close-modal">Cancelar</button><button class="btn btn-primary btn-sm" type="submit">Remover anúncio</button></div>
      </form>`);
  },
  'admin-user-verify'(el){
    if(!admGuard()) return;
    const u = STORE.users.find(x=>x.id===el.dataset.id); if(!u) return;
    u.verified = !u.verified;
    admLog(u.verified?'usuario.verificar':'usuario.desverificar', 'usuario', u.id);
    saveState(); toast(u.verified?'Usuário marcado como verificado.':'Verificação removida.'); render();
  },
  'admin-user-suspend'(el){
    if(!admGuard()) return;
    const u = STORE.users.find(x=>x.id===el.dataset.id); if(!u || u.role==='admin') return;
    const n = STORE.products.filter(p=>p.sellerId===u.id && p.status==='ativo').length;
    openModal(`<h3 style="font-size:20px;margin-bottom:6px;padding-right:30px">Suspender ${escapeHtml(u.name)}</h3>
      <p style="font-size:14px;color:var(--color-ink-muted);margin-bottom:16px">O login fica bloqueado${n?` e ${n} anúncio${n>1?'s':''} ativo${n>1?'s':''} ${n>1?'são pausados':'é pausado'}`:''}. Pedidos em andamento seguem até o fim.</p>
      <form data-form="admin-suspend-user" data-id="${u.id}">
        <div class="field"><label for="adm-sreason">Motivo</label><input class="input" id="adm-sreason" name="reason" type="text" placeholder="Ex.: denúncias confirmadas de anúncio falso" required></div>
        <div style="display:flex;gap:10px;justify-content:flex-end"><button type="button" class="btn btn-ghost btn-sm" data-action="close-modal">Cancelar</button><button class="btn btn-primary btn-sm" type="submit">Suspender conta</button></div>
      </form>`);
  },
  'admin-user-reactivate'(el){
    if(!admGuard()) return;
    const u = STORE.users.find(x=>x.id===el.dataset.id); if(!u) return;
    u.status = 'ativo'; u.suspendedReason = null;
    admLog('usuario.reativar', 'usuario', u.id);
    saveState(); toast('Conta reativada. Os anúncios continuam pausados até o vendedor reativar.'); render();
  },
  'admin-order-release'(el){
    if(!admGuard()) return;
    const o = STORE.orders.find(x=>x.id===el.dataset.id); if(!o) return;
    confirmDialog('Liberar pagamento ao vendedor?', `O repasse de ${money(admPayout(o))} do pedido ${o.id} é liberado agora e o pedido é concluído.`, 'Liberar pagamento', 'admin-order-release-confirm', `data-id="${o.id}"`);
  },
  'admin-order-release-confirm'(el){
    if(!admGuard()) return;
    const o = STORE.orders.find(x=>x.id===el.dataset.id); if(!o) return;
    const wasDispute = o.orderStatus==='em_disputa';
    o.orderStatus = 'concluido'; o.paymentReleasedAt = new Date().toISOString(); o.paymentReleaseReason = 'decisao_admin';
    if(o.dispute){ o.dispute.status = 'encerrada'; o.dispute.resolution = 'liberado_vendedor'; o.dispute.resolvedAt = o.paymentReleasedAt; }
    admLog('pedido.liberar', 'pedido', o.id, money(admPayout(o))+(wasDispute?' · disputa decidida a favor do vendedor':''));
    closeModal(); saveState(); toast('Pagamento liberado ao vendedor.'); render();
  },
  'admin-order-refund'(el){
    if(!admGuard()) return;
    const o = STORE.orders.find(x=>x.id===el.dataset.id); if(!o) return;
    openModal(`<h3 style="font-size:20px;margin-bottom:6px;padding-right:30px">Reembolsar o comprador</h3>
      <p style="font-size:14px;color:var(--color-ink-muted);margin-bottom:16px">${money(admPaid(o))} voltam para o comprador e o vendedor não recebe o repasse do pedido ${o.id}.</p>
      <form data-form="admin-refund-order" data-id="${o.id}">
        <div class="field"><label for="adm-rnote">Justificativa da decisão</label><input class="input" id="adm-rnote" name="note" type="text" placeholder="Ex.: fotos confirmam que faltou o ferro 4" required></div>
        <div style="display:flex;gap:10px;justify-content:flex-end"><button type="button" class="btn btn-ghost btn-sm" data-action="close-modal">Cancelar</button><button class="btn btn-primary btn-sm" type="submit">Reembolsar</button></div>
      </form>`);
  },
  'admin-report-resolve'(el){
    if(!admGuard()) return;
    const r = STORE.reports.find(x=>x.id===el.dataset.id); if(!r) return;
    const outcome = el.dataset.outcome, p = productById(r.productId);
    r.status = 'resolvida'; r.resolution = outcome; r.resolvedAt = new Date().toISOString();
    if(outcome==='anuncio_removido' && p){ admRemoveListing(p, r.reason); admLog('denuncia.remover_anuncio', 'anuncio', p.id, r.id+' · '+r.reason); }
    else admLog('denuncia.arquivar', 'denuncia', r.id, p ? p.brand+' '+p.model : '');
    saveState(); toast(outcome==='anuncio_removido'?'Anúncio removido e denúncia encerrada.':'Denúncia arquivada.'); render();
  },
});
Object.assign(FORM_HANDLERS, {
  'admin-search'(form){
    const {params} = parseHash(), p = new URLSearchParams(params.toString()), q = fv(form,'q').trim();
    if(q) p.set('q', q); else p.delete('q');
    const qs = p.toString(); go(form.dataset.base + (qs ? '?'+qs : ''));
  },
  'admin-remove-listing'(form){
    if(!admGuard()) return;
    const p = productById(form.dataset.id); if(!p) return;
    const reason = fv(form,'reason');
    admRemoveListing(p, reason); admLog('anuncio.remover', 'anuncio', p.id, reason);
    closeModal(); saveState(); toast('Anúncio removido.'); render();
  },
  'admin-suspend-user'(form){
    if(!admGuard()) return;
    const u = STORE.users.find(x=>x.id===form.dataset.id); if(!u) return;
    const reason = fv(form,'reason').trim(); if(!reason) return;
    u.status = 'suspenso'; u.suspendedReason = reason; u.suspendedAt = new Date().toISOString();
    let n = 0; STORE.products.forEach(p=>{ if(p.sellerId===u.id && p.status==='ativo'){ p.status='pausado'; p.pausedByAdmin=true; n++; } });
    admLog('usuario.suspender', 'usuario', u.id, reason+(n?` · ${n} anúncio${n>1?'s':''} pausado${n>1?'s':''}`:''));
    closeModal(); saveState(); toast('Conta suspensa.'); render();
  },
  'admin-refund-order'(form){
    if(!admGuard()) return;
    const o = STORE.orders.find(x=>x.id===form.dataset.id); if(!o) return;
    const note = fv(form,'note').trim(); if(!note) return;
    o.orderStatus = 'reembolsado'; o.refundedAt = new Date().toISOString();
    if(!o.dispute) o.dispute = {openedAt:o.refundedAt, reason:'Problema na entrega', text:'', status:'aberta', resolution:null};
    o.dispute.status = 'encerrada'; o.dispute.resolution = 'reembolsado'; o.dispute.note = note; o.dispute.resolvedAt = o.refundedAt;
    admLog('pedido.reembolsar', 'pedido', o.id, money(admPaid(o))+' · '+note);
    closeModal(); saveState(); toast('Comprador reembolsado.'); render();
  },
  'admin-order-note'(form){
    if(!admGuard()) return;
    const o = STORE.orders.find(x=>x.id===form.dataset.id); if(!o) return;
    const text = fv(form,'note').trim(); if(!text) return;
    o.adminNotes = o.adminNotes || [];
    o.adminNotes.push({at:new Date().toISOString(), adminId:STORE.currentUserId, text});
    admLog('pedido.nota', 'pedido', o.id, text.slice(0,80));
    saveState(); toast('Nota salva.'); render();
  },
  'admin-fee'(form){
    if(!admGuard()) return;
    const v = Number(fv(form,'fee'));
    if(!(v>=0 && v<=30)){ toast('Informe um percentual entre 0 e 30.'); return; }
    const old = STORE.settings.feeRate;
    // Freeze the old rate on existing orders so history does not change.
    STORE.orders.forEach(o=>{ if(o.feeRate==null) o.feeRate = old; });
    STORE.settings.feeRate = v/100;
    admLog('config.comissao', 'config', 'comissao', (old*100).toLocaleString('pt-BR')+'% → '+v.toLocaleString('pt-BR')+'%');
    saveState(); toast('Comissão atualizada para '+v.toLocaleString('pt-BR')+'%.'); render();
  },
});
// Links inside a dialog (account menu) close it when followed.
document.addEventListener('click', e=>{ if(e.target.closest && e.target.closest('a[data-close-modal]')) closeModal(); });



/* ============================================================
   INIT
   ============================================================ */
initStoreAsync();
