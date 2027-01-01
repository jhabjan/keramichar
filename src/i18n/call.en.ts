import type { callHr } from './call.hr.ts';
type CallDict = { [K in keyof typeof callHr]: (typeof callHr)[K] extends string ? string : string[] };
export const callEn: CallDict = {
  'call.ring': 'The phone is ringing…', 'call.take': 'Answer', 'call.no': 'Decline', 'call.bye': 'Hello? Hello! Can’t hear a thing again.', 'call.mute': 'The phone is on silent. Nobody else will call until the job is done.',
  'call.n.lady': 'Mrs Vesna (bathroom)', 'call.n.terr': 'Mr Drago (terrace)', 'call.n.kit': 'The kitchen guy', 'call.n.unk': 'Unknown number', 'call.n.rec': 'Recruiter',
  'call.ask': [
    'lady|Good morning. I’ve been waiting for you since eight. Eight last Tuesday.', 'terr|The terrace is waiting for you. So am I, on it. It’s raining.', 'kit|Hello, is that the tiler? We’re cooking on the balcony. Today it’s goulash.', 'lady|You said “just a quick coffee”. Where is that coffee, in Brazil?',
    'terr|I bought beer, as you said. I drank it. I bought more. Are you coming?', 'kit|Just checking you’re alive. My wife has a bet on it.', 'unk|I got your number from a man you never turned up for. He says you’re excellent.', 'lady|I’ve been showering at my sister’s for three weeks. She sends her regards. Not nice ones.',
    'terr|What do I tell my mother-in-law, when can we use the terrace?', 'kit|Another tiler came to have a look. He laughed. When are you coming?', 'unk|It’s only two square metres. Today? Tomorrow? Ever?', 'lady|We put the bathtub in the hallway. The neighbours are already using it. When will you be here?',
  ],
  'call.askIt': [
    'rec|Hi! I see ten years of React experience. We need someone for tiles.', 'rec|We offer a competitive salary, fruit on Fridays and knee pads.', 'lady|Are you the computer person? My printer doesn’t work. Neither does my bathroom.', 'unk|Your old company here. Production is down and only you know the password.', 'kit|You said the kitchen is finished on your machine. On mine it isn’t.',
  ],
  'call.say': [
    'I’m just buying adhesive for you.|For three weeks? How much are you buying?|Then buy a watch as well.', 'I’ll be there tomorrow morning.|Noted. Under all the other tomorrows.|Which tomorrow? So I know when to make coffee.', 'The tiles are stuck at the border.|We bought them round the corner.|Which border? The border of my patience?',
    'The van won’t start.|I can hear a radio. Is the van singing?|Last time it was your bicycle that wouldn’t start.', 'I’m waiting for the base to dry.|What base? You haven’t even started.|We’re drying too. From waiting.', 'Almost there, two traffic lights away.|We live in a village. There are no traffic lights.|Lovely. By Christmas, then.',
    'I can’t hear you, I’m entering a tunnel.|I can hear a mallet. What kind of tunnel is that?|Is it the same tunnel as last time?', 'The supplier sent the wrong colour.|We ordered white. How can white be wrong?|Wrong is fine, as long as it’s on the floor.', 'My back has gone.|Tell it to come back by Monday.|Mine too. From carrying water from next door.', 'Just this one tile and I’m on my way.|You said that twenty tiles ago.|Fine. And how many come after it?',
  ],
  'call.sayIt': ['It works on my tile.|Then I’m coming to shower at yours.|Great. I’m moving onto your tile.', 'It’s in the next sprint.|I don’t need a race. I need a floor.|Sprint all you like, just towards me.', 'The floor is in beta.|When is the one you can walk on coming out?|The beta is leaking into our living room.', 'Have you tried going out and in again?|I have. Still no tiles.|We tried. Now we’re locked out.'],
};
