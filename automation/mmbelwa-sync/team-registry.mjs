// Stable internal IDs, not API IDs. Explicitly persisted; never recompute on a rename.
// Names/aliases from the current NRFA roster. No inferred spelling or partial-name aliases.
export const TEAMS = Object.freeze([
  {
    "id": "nrfa-chibavi-real-stars",
    "name": "Chibavi Real Stars FC",
    "aliases": []
  },
  {
    "id": "nrfa-chihame-all-stars",
    "name": "Chihame All Stars FC",
    "aliases": []
  },
  {
    "id": "nrfa-chipolopolo-boys",
    "name": "Chipolopolo Boys FC",
    "aliases": []
  },
  {
    "id": "nrfa-chintheche-united",
    "name": "Chintheche United FC",
    "aliases": []
  },
  {
    "id": "nrfa-chizumulu-united",
    "name": "Chizumulu United FC",
    "aliases": []
  },
  {
    "id": "nrfa-jenda-united",
    "name": "Jenda United FC",
    "aliases": [
      "Jenda United"
    ]
  },
  {
    "id": "nrfa-ekwendeni",
    "name": "Ekwendeni FC",
    "aliases": []
  },
  {
    "id": "nrfa-chilumba-barracks",
    "name": "Chilumba Barracks FC",
    "aliases": [
      "Chilumba Barracks"
    ]
  },
  {
    "id": "nrfa-euthini-veterans",
    "name": "Euthini Veterans FC",
    "aliases": [
      "Euthini Kuseri FC",
      "Euthini Kuseli FC",
      "Euthini Kuseri",
      "Euthini Kuseli",
      "Euthinin Veterans"
    ]
  },
  {
    "id": "nrfa-lube-masters",
    "name": "Lube Masters FC",
    "aliases": [
      "Lube Masters"
    ]
  },
  {
    "id": "nrfa-mmbelwa-warriors",
    "name": "M'mbelwa Warriors FC",
    "aliases": []
  },
  {
    "id": "nrfa-luviri",
    "name": "Luviri FC",
    "aliases": [
      "Luviri Sundowns FC",
      "Luviri Sundowns"
    ]
  },
  {
    "id": "nrfa-mafu-stars",
    "name": "Mafu Stars FC",
    "aliases": [
      "MAFU Stars"
    ]
  },
  {
    "id": "nrfa-raiply",
    "name": "Raiply FC",
    "aliases": []
  },
  {
    "id": "nrfa-vision-s-academy",
    "name": "Vision S Academy",
    "aliases": []
  },
  {
    "id": "nrfa-mzwawa",
    "name": "Mzwawa FC",
    "aliases": [
      "Mzwazwa FC",
      "Mzwawa Fc"
    ]
  },
  {
    "id": "nrfa-wovwe-vision",
    "name": "Wovwe Vision FC",
    "aliases": [
      "Wovwe FC",
      "Wovwe Vision"
    ]
  },
  {
    "id": "nrfa-kapotolora",
    "name": "Kapotolora FC",
    "aliases": [
      "Hapotolora FC"
    ]
  },
  {
    "id": "nrfa-thumbi",
    "name": "Thumbi FC",
    "aliases": [
      "Thumbi United"
    ]
  },
  {
    "id": "nrfa-mhuju",
    "name": "Mhuju FC",
    "aliases": []
  },
  {
    "id": "nrfa-air-sport",
    "name": "Air Sport FC",
    "aliases": [
      "Airsport FC",
      "AirSport FC"
    ]
  },
  {
    "id": "nrfa-mphompha",
    "name": "Mphompha FC",
    "aliases": []
  },
  {
    "id": "nrfa-nthalire-united",
    "name": "Nthalire United FC",
    "aliases": []
  },
  {
    "id": "nrfa-bwabwa-united",
    "name": "Bwabwa United",
    "aliases": []
  },
  {
    "id": "nrfa-nad",
    "name": "NAD FC",
    "aliases": [
      "NAD"
    ]
  },
  {
    "id": "nrfa-madede",
    "name": "Madede FC",
    "aliases": []
  },
  {
    "id": "nrfa-euthini-arrows",
    "name": "Euthini Arrows FC",
    "aliases": [
      "Euthini Arrows"
    ]
  },
  {
    "id": "nrfa-chamaliwa",
    "name": "Chamaliwa FC",
    "aliases": []
  },
  {
    "id": "nrfa-chipohlambo-mpherembe",
    "name": "Chipohlambo/Mpherembe",
    "aliases": [
      "Chipohlambo FC",
      "Chipohlambo",
      "Chipohlambo United FC",
      "Chipohlambo United"
    ]
  },
  {
    "id": "nrfa-kamsolo",
    "name": "Kamsolo FC",
    "aliases": []
  },
  {
    "id": "nrfa-malidade",
    "name": "Malidade FC",
    "aliases": []
  },
  {
    "id": "nrfa-chipelembe",
    "name": "Chipelembe FC",
    "aliases": [
      "Chiprerembe FC",
      "Chiperembe FC"
    ]
  },
  {
    "id": "nrfa-moyale-reserve",
    "name": "Moyale Reserve FC",
    "aliases": [
      "Moyale Barracks Rsv",
      "Moyale Reserve"
    ]
  },
  {
    "id": "nrfa-sonda-united",
    "name": "Sonda United FC",
    "aliases": []
  },
  {
    "id": "nrfa-masamba-asiyana",
    "name": "Masamba Asiyana FC",
    "aliases": [
      "Masamba Asiyana"
    ]
  },
  {
    "id": "nrfa-blue-spot",
    "name": "Blue Spot FC",
    "aliases": ["Blue Sport"]
  },
  {
    "id": "nrfa-mzuzu-town-rangers",
    "name": "Mzuzu Town Rangers FC",
    "aliases": [
      "Mzuzu Tough Rangers",
      "Town Rangers"
    ]
  },
  {
    "id": "nrfa-likoma-united",
    "name": "Likoma United FC",
    "aliases": [
      "Likoma FC",
      "Likoma Utd FC",
      "Likoma Utd",
      "Likoma United"
    ]
  },
  {
    "id": "nrfa-tough-rangers",
    "name": "Tough Rangers FC",
    "aliases": []
  },
  {
    "id": "nrfa-chikaya-rangers",
    "name": "Chikaya Rangers FC",
    "aliases": [
      "Chikaya FC"
    ]
  },
  {
    "id": "nrfa-danger-boys",
    "name": "Danger Boys FC",
    "aliases": []
  },
  {
    "id": "nrfa-esigohleni",
    "name": "Esigohleni FC",
    "aliases": []
  },
  {
    "id": "nrfa-kazomba-hardknockers",
    "name": "Kazomba Hardknockers FC",
    "aliases": [
      "Hazomba Hardknockers",
      "Kazomba HK"
    ]
  },
  {
    "id": "nrfa-luwerezi-pirates",
    "name": "Luwerezi Pirates FC",
    "aliases": []
  },
  {
    "id": "nrfa-khosolo",
    "name": "Khosolo FC",
    "aliases": []
  },
  {
    "id": "nrfa-solola",
    "name": "Solola FC",
    "aliases": [
      "Solora FC"
    ]
  },
  {
    "id": "nrfa-mzimba-united",
    "name": "Mzimba United FC",
    "aliases": [
      "Mzimba United"
    ]
  }
].map(t=>Object.freeze({...t,aliases:Object.freeze(t.aliases)})));

export function normalizeName(value){
 if(typeof value!=='string')return '';
 return value.normalize('NFKC').toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9]+/g,' ').trim()
  .replace(/\b(?:football club|fc)$/,'').replace(/\butd\b/g,'united').replace(/\s+/g,' ').trim();
}
export function buildTeamRegistry(teams=TEAMS){
 const byId=new Map(),byName=new Map();
 for(const t of teams){
  if(!t.id||!normalizeName(t.name)||byId.has(t.id))throw Error('Invalid or duplicate team ID: '+t.id);
  byId.set(t.id,t);
  for(const alias of [t.name,...t.aliases]){
   const key=normalizeName(alias);if(!key)throw Error('Empty alias: '+t.id);
   const hits=byName.get(key)??new Set();hits.add(t.id);byName.set(key,hits);
  }
 }
 const collisions=[...byName].filter(([,ids])=>ids.size!==1).map(([key,ids])=>({key,ids:[...ids]}));
 return {byId,byName,collisions,resolve(name){
  const hits=byName.get(normalizeName(name));
  return hits?.size===1?byId.get([...hits][0]):null;
 }};
}
