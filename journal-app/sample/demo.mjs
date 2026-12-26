// Made-up people, places and conversations, for trying the journal without anyone's real data.
export const NOW = Date.UTC(2026, 11, 25, 2, 40); // Thursday, December 24, 2026, 8:40 PM Central
const ms = (date, h, m = 0) => Date.parse(`${date}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00-06:00`);
const visit = (id, date, a, b, name, lat, lon, address, w = [], home = false) => ({ id, start: ms(date, ...a), end: ms(date, ...b), minutes: (ms(date, ...b) - ms(date, ...a)) / 6e4, lat, lon, address, with: w, home, _n: name });

const SPOTS = { // name: [lat, lon, address]
  Home: [26.301, -98.163, '100 Sample Rd'], Office: [26.262, -98.215, '200 Example Ave'], 'Grace Chapel': [26.283, -98.19, '300 Demo St'],
  'La Palma Grill': [26.204, -98.23, '410 Test Blvd'], 'Lincoln Elementary': [26.31, -98.17, '55 School Ln'], 'Riverside Park': [26.24, -98.25, '12 Park Rd'], 'Nora Beltran’s house': [26.22, -98.29, '918 Orchid Dr'],
};
const at = (id, date, a, b, name, w) => visit(id, date, a, b, name, ...SPOTS[name], w, name === 'Home');

export const files = {
  'growth-settings.json': { family: [{ name: 'Elena', aka: ['Mi Amor', 'Mosa'] }, { name: 'Sofia', aka: ['Sofi'] }, { name: 'Mateo', aka: ['Teo'] }, { name: 'Lucas', aka: ['Luquitas'] }, { name: 'Carmen', aka: ['Mom'] }],
    weight: { start: 204, startDate: '2026-12-01', goal: 190, goalDate: '2027-06-30' } },
  'people-seed.json': [
    { name: 'Elena', relation: 'Wife', birthday: '1984-03-09' }, { name: 'Sofia', relation: 'Daughter', birthday: '2009-05-21' }, { name: 'Mateo', relation: 'Son', birthday: '2019-10-02' },
    { name: 'Lucas', relation: 'Son', birthday: '2022-02-14' }, { name: 'Carmen', relation: 'Mother', birthday: '1950-07-16' }, { name: 'Ray Dominguez', relation: 'Army buddy', group: 'friends' },
    { name: 'Pastor Neil', relation: 'Pastor', group: 'church' }, { name: 'Nora Beltran', relation: 'Homeowner', group: 'customers' }, { name: 'Hector Luna', relation: 'Crew foreman', group: 'team' }, { name: 'Dana Whitfield', relation: 'Shingle supplier', group: 'team' },
  ],
  'people.json': { people: { 'f-mateo': { name: 'Mateo', notes: 'Afraid of the dark, likes the hall light on.\nWants a red bike with a bell.' } }, ignored: [] },
  'place-names.json': Object.entries(SPOTS).filter(([n]) => n !== 'Home' && n !== 'La Palma Grill').map(([name, [lat, lon]]) => ({ name, lat, lon })),
  'weights.json': [{ date: '2026-12-05', lbs: 203.6 }, { date: '2026-12-12', lbs: 202.4 }, { date: '2026-12-19', lbs: 201.2 }],

  '2026-12-24.json': {
    growth: { walk: true, family: [{ name: 'Mateo', what: 'Built the bike together' }, { name: 'Elena', what: 'Cooked tamales side by side' }], faith: [{ kind: 'church', what: 'Christmas Eve service' }] },
    personal: {
      summary: 'Tamales with Elena in the morning, a talk with Mateo about his school play, and Christmas Eve service with everyone.',
      recordings: [
        { id: 'r1', time: '7:10 PM', source: 'bee', who: 'Elena', title: 'Plans for Christmas morning', summary: 'Gifts at 8, then breakfast at Carmen’s house. Elena wants the kids to call their cousins first.', transcript: '7:10 PM Elena: Let’s do gifts at eight, before your mom wakes up the whole street.\n7:11 PM You: Eight works. Breakfast at her house after?\n7:11 PM Elena: Yes. And the kids call their cousins first.' },
        { id: 'r2', time: '3:15 PM', source: 'bee', who: 'Mateo', title: 'Mateo’s school play', summary: 'He has four lines in the January play and is nervous about the last one. You promised to practice with him every night.',
          transcript: '3:15 PM Mateo: My teacher gave me four lines.\n3:16 PM You: Four! Which one is the hard one?\n3:16 PM Mateo: The last one. I forget it in front of the class.\n3:17 PM You: We’ll practice every night until it’s easy.\n3:41 PM Ray: Hey, are you still coming to the veterans breakfast Saturday?\n3:42 PM You: I’ll be there. You need me to bring anything?\n3:43 PM Ray: Just the coffee. My friend from the legion is bringing the rest.' },
      ],
      entries: [{ id: 'e1', time: '11:20 AM', who: 'Carmen', channel: 'text', what: 'She made two extra dozen tamales and wants you to pick them up before 5.' }, { id: 'e2', time: '9:05 AM', who: 'Tony', channel: 'text', what: 'Asked if the truck is still for sale.' }],
      todo: [{ id: 't1', text: 'Practice the last line of the play with Mateo', who: 'Mateo', due: '' }, { id: 't2', text: 'Bring coffee to the veterans breakfast', who: 'Ray Dominguez', due: '2026-12-26' }, { id: 't3', text: 'Pick up tamales from Carmen before 5', who: 'Carmen', due: '2026-12-24' }],
      calls: ['Filed Tony’s text as personal because the truck is not a company truck.'],
    },
    business: {
      summary: 'Short day. Nora approved the estimate and the crew is set for Monday.',
      recordings: [{ id: 'b1', time: '10:05 AM', source: 'call', who: 'Nora Beltran', title: 'Nora approved the estimate', summary: 'She said yes to the full estimate with the ridge vent added, and wants to start Monday.', transcript: '10:05 AM Nora: We talked it over and we want to go ahead with the estimate.\n10:06 AM You: Great. With the ridge vent?\n10:06 AM Nora: Yes, add it. Can you start Monday?' },
        { id: 'b2', time: '10:40 AM', source: 'bee', who: 'Hector Luna', title: 'Crew plan for Monday', summary: 'Hector has five men for the tear-off and needs shingles on site by 7:30.', transcript: '10:40 AM Hector: I have five for the tear-off.\n10:41 AM You: Shingles will be there by seven thirty.' }],
      entries: [{ id: 'be1', time: '11:45 AM', who: 'Dana Whitfield', channel: 'email', what: 'Confirmed delivery of materials for Monday at 7:00 AM and sent the invoice.' }, { id: 'be2', time: '9:30 AM', who: 'Paul Reyes', channel: 'whatsapp', what: 'Has a leak over the garage and asked for an inspection next week.' }],
      todo: [{ id: 'bt1', text: 'Send Nora the updated estimate with the ridge vent', who: 'Nora Beltran', due: '2026-12-26', from: 'needs-you' }, { id: 'bt2', text: 'Set an inspection time with Paul Reyes', who: 'Paul Reyes', due: '2026-12-28' }],
    },
  },
  '2026-12-24.notes.json': [{ id: 'aaaaaaaaaaa1', time: '8:05 PM', text: 'Lucas fell asleep on my shoulder during the last song. I don’t want to forget that.', photos: ['aaaaaaaaaaaaaaa1'], people: ['Lucas'], place: 'Grace Chapel' }],
  '2026-12-24.places.json': { visits: [at('v1', '2026-12-24', [9, 50], [11, 0], 'Office', ['Hector Luna']), at('v2', '2026-12-24', [12, 10], [13, 5], 'La Palma Grill', ['Elena', 'Sofia']), at('v3', '2026-12-24', [18, 0], [18, 55], 'Grace Chapel', ['Elena', 'Mateo', 'Lucas', 'Sofia'])],
    meals: [{ id: 'v2', meal: 'lunch', start: ms('2026-12-24', 12, 10), end: ms('2026-12-24', 13, 5), lat: 26.204, lon: -98.23, address: '410 Test Blvd', with: ['Elena', 'Sofia'], candidates: [{ name: 'La Palma Grill', meters: 20 }, { name: 'Taqueria Rio', meters: 60 }, { name: 'Corner Bakery', meters: 90 }], guess: 'La Palma Grill' }] },

  '2026-12-23.json': {
    growth: { walk: true, family: [{ name: 'Sofia', what: 'Drove her to practice and talked about college' }], learning: ['Finished the chapter on listening first'] },
    personal: { summary: 'A long drive with Sofia, and a checkup with good news.',
      recordings: [{ id: 'r3', time: '5:30 PM', source: 'bee', who: 'Sofia', title: 'Sofia is thinking about nursing', summary: 'She wants to visit two colleges in the spring and asked if you would come with her.', transcript: 'Sofia: I think I want to do nursing.\nYou: What made you think of it?\nSofia: When Grandma was in the hospital. I liked how they talked to her.' },
        { id: 'r4', time: '9:00 AM', source: 'bee', who: 'Dr. Shah', title: 'Checkup', summary: 'The doctor said your blood pressure is down and to keep walking every day.', transcript: '' }],
      entries: [{ id: 'e3', time: '8:15 PM', who: 'Pastor Neil', channel: 'call', what: 'Asked you to read a scripture at the Christmas Eve service.' }], todo: [{ id: 't4', text: 'Pick two spring dates for college visits', who: 'Sofia' }] },
    business: { summary: 'Measured the Beltran roof and sent the estimate.', recordings: [{ id: 'b3', time: '1:20 PM', source: 'bee', who: 'Nora Beltran', title: 'Measuring the roof', summary: 'Two layers of old shingles and soft decking by the chimney. She asked about a warranty.', transcript: '' }], entries: [], todo: [] },
  },
  '2026-12-23.places.json': { visits: [at('v4', '2026-12-23', [13, 0], [14, 25], 'Nora Beltran’s house', ['Nora Beltran']), at('v5', '2026-12-23', [14, 45], [17, 5], 'Office', ['Hector Luna'])], meals: [] },
  '2026-12-20.json': { growth: { walk: false, family: [{ name: 'Lucas', what: 'Fed the ducks at the park' }], faith: [{ kind: 'church', what: 'Sunday service' }] },
    personal: { summary: 'Church, then the park with the boys.', recordings: [{ id: 'r5', time: '2:30 PM', source: 'bee', who: 'Lucas, Mateo', title: 'Ducks at the park', summary: 'Lucas named every duck. Mateo asked for a red bike with a bell.', transcript: '' }], entries: [{ id: 'e4', time: '6:10 PM', who: 'Elena', channel: 'text', what: 'Reminded you the electric bill is due on the 28th.' }], todo: [] } },
  '2026-12-20.notes.json': [{ id: 'aaaaaaaaaaa2', time: '4:00 PM', text: 'Best afternoon in a long time. The boys ran until the sun went down.', photos: ['aaaaaaaaaaaaaaa2'], people: ['Mateo', 'Lucas'], place: 'Riverside Park' }],
  '2026-12-20.places.json': { visits: [at('v6', '2026-12-20', [10, 0], [12, 0], 'Grace Chapel', ['Elena', 'Mateo', 'Lucas']), at('v7', '2026-12-20', [14, 0], [16, 30], 'Riverside Park', ['Mateo', 'Lucas'])], meals: [] },
};

// ---------- drawn stand-ins for photos ----------
const svg = (w, h, body) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w * 3}" height="${h * 3}">${body}</svg>`);
const LONG = c => `<path d="M26 56C22 22 78 22 74 56C75 74 80 82 78 92H22C20 82 25 74 26 56z" fill="${c}"/>`;
const TOP = { long: c => `<path d="M31 50C30 28 44 24 54 27C67 29 71 40 69 51C62 48 55 43 52 36C48 43 40 48 31 50z" fill="${c}"/>`, short: c => `<path d="M30 49C27 27 42 21 52 23C67 22 73 33 70 49C67 44 66 40 63 38C54 40 42 40 36 37C33 40 32 44 30 49z" fill="${c}"/>`,
  curl: c => [[34, 36], [42, 29], [52, 27], [61, 30], [67, 37], [31, 44], [69, 45]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="7.500" fill="${c}"/>`).join(''), cap: c => `<path d="M29 43C29 24 71 24 71 43z" fill="${c}"/><path d="M50 40C64 39 78 42 82 47C70 46 60 46 50 46z" fill="${c}"/>` };
function portrait([bg, skin, hair, style, shirt, extra = '']) {
  return svg(100, 100, `<rect width="100" height="100" fill="${bg}"/><circle cx="82" cy="16" r="30" fill="#fff" opacity=".28"/>${style === 'long' ? LONG(hair) : ''}<path d="M14 104C15 82 32 78 50 78S85 82 86 104z" fill="${shirt}"/><path d="M42 64H58V78C58 86 42 86 42 78z" fill="${skin}"/><path d="M42 70C46 75 54 75 58 70V74C53 79 47 79 42 74z" opacity=".16"/>
    <ellipse cx="50" cy="51" rx="19.500" ry="23" fill="${skin}"/><path d="M50 28A19.500 23 0 0 1 50 74C62 68 62 36 50 28z" opacity=".05"/>${TOP[style](hair)}<circle cx="42.500" cy="52" r="2" fill="#2a1a14"/><circle cx="57.500" cy="52" r="2" fill="#2a1a14"/><path d="M38.500 46.500q4-2.500 7.500-.5M54 46q4-2 7.500.5" fill="none" stroke="${hair}" stroke-width="1.700" stroke-linecap="round"/><path d="M50 53l-1.500 6h3" fill="none" stroke="#000" stroke-opacity=".22" stroke-width="1.300" stroke-linecap="round"/><path d="M42.500 63.500Q50 70 57.500 63.500Q50 66 42.500 63.500z" fill="#fff" stroke="#7c2f28" stroke-width="1.200" stroke-linejoin="round"/>${extra}`);
}
const LOOK = {
  'f-elena': ['#f4a261', '#d9a07a', '#3a1f17', 'long', '#1f6f63'], 'f-sofia': ['#a9d6c4', '#e0ad87', '#5b2f1d', 'long', '#f2c230'], 'f-mateo': ['#8ecae6', '#d59a72', '#2a1812', 'short', '#d8402f'],
  'f-lucas': ['#ffd166', '#e3b08a', '#4a2a1a', 'curl', '#3b7dd8'], 'f-carmen': ['#e5b7c4', '#cf9870', '#b9b2ad', 'curl', '#6b3a6e', '<g fill="none" stroke="#3b2a26" stroke-width="1.300"><circle cx="42.500" cy="52" r="5.500"/><circle cx="57.500" cy="52" r="5.500"/><path d="M48 52h4"/></g>'],
  'f-ray-dominguez': ['#b7c3a1', '#b97b54', '#2c3b2a', 'cap', '#8a5a2f'], 'f-nora-beltran': ['#cdb7e8', '#c98e66', '#1f1512', 'long', '#e76f51'], 'f-hector-luna': ['#9fb8cc', '#b67a50', '#e0a526', 'cap', '#e2762b'],
};
const CHAPEL = svg(120, 90, `<defs><linearGradient id="s" x2="0" y2="1"><stop stop-color="#1b2350"/><stop offset="1" stop-color="#d9745c"/></linearGradient></defs><rect width="120" height="90" fill="url(#s)"/><g fill="#fff">${[[12, 10], [28, 20], [44, 8], [88, 12], [106, 24], [98, 6]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r=".8"/>`).join('')}</g><path d="M0 74Q40 64 120 72V90H0z" fill="#241a3a"/><path d="M34 76V46L60 28L86 46V76z" fill="#f2dfc8"/><path d="M60 28L86 46V76H60z" fill="#d9bfa6"/><path d="M29 49L60 26L91 49L88 52L60 31L32 52z" fill="#6b2f3a"/><path d="M59 8h2v5h4v2h-4v13h-2V15h-4v-2h4z" fill="#fff2cf"/><path d="M52 76V60Q60 50 68 60V76z" fill="#ffc451"/><g fill="#ffd98a"><path d="M39 66V56q4-5 8 0V66zM73 66V56q4-5 8 0V66z"/></g><path d="M48 90L53 76H67L74 90z" fill="#ffc451" opacity=".45"/>`);
const PARK = svg(120, 90, `<defs><linearGradient id="k" x2="0" y2="1"><stop stop-color="#ffb35c"/><stop offset="1" stop-color="#ffe2a8"/></linearGradient></defs><rect width="120" height="90" fill="url(#k)"/><circle cx="84" cy="40" r="13" fill="#fff3cf"/><path d="M0 46Q30 36 60 45T120 42V90H0z" fill="#6f9a5b"/><path d="M0 60Q40 50 120 58V90H0z" fill="#3f86a8"/><path d="M76 59h18M79 63h13M81 67h8" stroke="#ffe2a8" stroke-width="1.500" stroke-linecap="round" opacity=".8"/><path d="M0 78Q50 68 120 80V90H0z" fill="#35603c"/><path d="M16 74V40h4V74z" fill="#5a3a26"/><path d="M4 42Q2 22 18 20Q34 20 33 40Q20 48 4 42z" fill="#2f5a37"/>${[[56, 63], [70, 67], [104, 64]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="4.500" ry="2.300" fill="#fff"/><circle cx="${x + 4}" cy="${y - 3}" r="1.900" fill="#fff"/><path d="M${x + 5.5} ${y - 3.400}l2.600.7-2.600.8z" fill="#f08a24"/>`).join('')}<g><circle cx="44" cy="62" r="4" fill="#4a2a1a"/><path d="M39 82V70q5-6 10 0V82z" fill="#d8402f"/><circle cx="57" cy="70" r="3.400" fill="#4a2a1a"/><path d="M53 84V76q4-5 8 0V84z" fill="#2f63c0"/></g>`);
export const pictures = { faces: Object.fromEntries(Object.entries(LOOK).map(([k, v]) => [k, portrait(v)])), photos: { aaaaaaaaaaaaaaa1: CHAPEL, aaaaaaaaaaaaaaa2: PARK } };
for (const id of Object.keys(LOOK)) files['people.json'].people[id] = { ...files['people.json'].people[id], photo: 'demo' };
