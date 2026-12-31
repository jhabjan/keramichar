/** Prijenosi uživo koje postaje same objavljuju. `game` je glazba koju igra slaže sama i radi bez interneta. */
export const STATIONS = {
  max: { name: 'Radio Max', place: 'Varaždin', url: 'https://azuracast.novi-net.net/radio/8010/radiomax.aac' },
  r105: { name: 'Radio 105', place: 'Međimurje', url: 'https://azuracast.novi-net.net/radio/8050/radio105.aac' },
  rkc: { name: 'Radio Koprivnica', place: 'Podravina', url: 'https://ec2s.crolive.com.hr/RadioKoprivnica' },
  zagorski: { name: 'Zagorski radio', place: 'Zagorje', url: 'https://s8.iqstreaming.com:2020/stream/zagorski/stream' },
  kaj: { name: 'Radio Kaj', place: 'Zagorje', url: 'https://s8.iqstreaming.com:2020/stream/radio-kaj2/stream' },
  banovina: { name: 'Radio Banovina', place: 'Glina', url: 'https://audio.radio-banovina.hr:7000/stream' },
  hr2: { name: 'HR 2', place: 'Hrvatski radio', url: 'https://playerservices.streamtheworld.com/api/livestream-redirect/PROGRAM2.mp3' },
  stubica: { name: 'Radio Stubica', place: 'Donja Stubica', url: 'https://c8.hostingcentar.com/streams/radiostubica/' },
  game: { name: '', place: '', url: '' },
};
export type Station = keyof typeof STATIONS;
export const ORDER = Object.keys(STATIONS) as Station[];
