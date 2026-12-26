const $ = (id) => document.getElementById(id);
const form = $('form');
const input = $('login');
const button = form.querySelector('button');
const hanger = $('hanger');
let current;

const say = (text) => { $('speech').textContent = text; };

function addStep({ kind, text, colours }) {
  const li = document.createElement('li');
  for (const colour of colours ?? []) {
    const dot = document.createElement('span');
    dot.className = 'swatch';
    dot.style.background = colour;
    li.append(dot);
  }
  const before = { look: 'Had a closer look at ', yarn: 'Picked ', motif: 'Knitted: ', words: 'Stitched on the words ' }[kind] ?? '';
  li.append(before + text);
  $('steps').append(li);
}

function hang(result, fresh) {
  current = result;
  // The server draws this picture and escapes every word in it.
  hanger.innerHTML = result.svg;
  hanger.classList.toggle('knitting', fresh);
  hanger.classList.add('finished');
  say(result.sweater.greeting);
  $('tag-title').textContent = `${result.login}, ${result.year}`;
  $('reasons').replaceChildren(...result.sweater.motifs.map((m) => {
    const li = document.createElement('li');
    const why = document.createElement('b');
    why.textContent = m.because;
    li.append(why, m.remark);
    return li;
  }));
  const nth = result.visits > 1 ? `Sweater number ${result.visits} for you. ` : '';
  $('made').textContent = `${nth}${result.demo ? 'This is a demo. The GitHub year behind it is invented.' : 'Made only from public GitHub activity.'}`;
  $('tag').hidden = false;
}

async function knit(login) {
  button.disabled = true;
  document.body.classList.add('working');
  $('steps').replaceChildren();
  $('tag').hidden = true;
  hanger.classList.remove('knitting', 'finished');
  const waiting = document.createElement('p');
  waiting.className = 'empty';
  waiting.textContent = 'Knitting...';
  hanger.replaceChildren(waiting);
  let failed = 'Grandma dropped a stitch. Please try again.';
  try {
    const res = await fetch('api/knit', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login }) });
    if (!res.ok) {
      failed = (await res.json()).error;
      throw new Error(failed);
    }
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let rest = '';
    let done = false;
    while (true) {
      const { value, done: end } = await reader.read();
      if (end) break;
      const lines = (rest + value).split('\n');
      rest = lines.pop();
      for (const line of lines) {
        const event = JSON.parse(line);
        if (event.type === 'step') { addStep(event); if (event.kind === 'read') say(`${event.text}...`); }
        if (event.type === 'error') { failed = event.text; throw new Error(failed); }
        if (event.type === 'sweater') {
          done = true;
          hang(event, true);
          history.replaceState(null, '', `?u=${encodeURIComponent(event.login)}`);
        }
      }
    }
    if (!done) throw new Error(failed);
    if (matchMedia('(max-width: 860px)').matches) hanger.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch {
    say(failed);
    waiting.textContent = 'No sweater this time.';
    hanger.replaceChildren(waiting);
  } finally {
    button.disabled = false;
    document.body.classList.remove('working');
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const login = input.value.trim().replace(/^@/, '');
  if (login) knit(login);
});

$('save').addEventListener('click', async () => {
  const svg = hanger.querySelector('svg').cloneNode(true);
  const [, , w, h] = svg.getAttribute('viewBox').split(' ').map(Number);
  svg.setAttribute('width', w);
  svg.setAttribute('height', h);
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = (w + 60) * 2;
    canvas.height = (h + 60) * 2;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#f7b8c4';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 60, 60, w * 2, h * 2);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `ugly-sweater-${current.login}.png`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  } catch {
    say("The picture wouldn't save, dear. Take a screenshot instead.");
  } finally {
    URL.revokeObjectURL(url);
  }
});

$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    $('copy').textContent = 'Link copied';
  } catch {
    $('copy').textContent = 'Copy it from the address bar';
  }
  setTimeout(() => { $('copy').textContent = 'Copy a link'; }, 2500);
});

const wanted = new URLSearchParams(location.search).get('u');
if (wanted) {
  input.value = wanted;
  const res = await fetch(`api/sweater?u=${encodeURIComponent(wanted)}`).catch(() => null);
  if (res?.ok) hang(await res.json(), false);
}
