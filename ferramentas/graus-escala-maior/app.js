(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const music = window.MajorScale;
  const keySelect = $('tonalidade');
  const showNotes = $('mostrar-notas');
  const twoOctaves = $('duas-oitavas');
  const tempo = $('andamento');
  const status = $('audio-status');
  const instrument = document.querySelector('.instrument');
  let notes = [], selected = 0, context, master, waveform;
  let generation = 0, timers = [], voices = [];
  const preferenceKey = 'cvf-graus-maior-v1';
  const idleMessage = 'Som ativado ao tocar. Ajuste o volume do seu dispositivo para ouvir com conforto.';

  keySelect.replaceChildren(...music.keys.map(key => {
    const option = document.createElement('option');
    option.value = key.id; option.textContent = key.label; return option;
  }));
  $('nomes-graus').replaceChildren(...music.names.map((name, i) => {
    const item = document.createElement('div');
    const roman = document.createElement('strong'); roman.textContent = music.romans[i];
    item.append(roman, document.createTextNode(name)); return item;
  }));
  // Preferências são opcionais: a ferramenta também funciona com armazenamento bloqueado.
  try {
    const saved = JSON.parse(localStorage.getItem(preferenceKey) || 'null');
    if (saved && typeof saved === 'object') {
      if (music.keys.some(key => key.id === saved.key)) keySelect.value = saved.key;
      if (typeof saved.show === 'boolean') showNotes.checked = saved.show;
      if (typeof saved.two === 'boolean') twoOctaves.checked = saved.two;
      if (['up', 'down', 'both'].includes(saved.direction)) $('direcao').value = saved.direction;
      if (Number.isFinite(saved.tempo) && saved.tempo >= 40 && saved.tempo <= 160) tempo.value = saved.tempo;
    }
  } catch (_) { /* Sem armazenamento persistente. */ }
  function save() {
    try { localStorage.setItem(preferenceKey, JSON.stringify({key: keySelect.value, show: showNotes.checked, two: twoOctaves.checked, direction: $('direcao').value, tempo: Number(tempo.value)})); } catch (_) { /* Opcional. */ }
  }
  function message(text, error = false) { status.textContent = text; status.classList.toggle('error', error); }
  function stop(resetMessage = true) {
    generation++;
    timers.forEach(clearTimeout); timers = [];
    voices.forEach(voice => { try { voice.stop(); } catch (_) { /* Já encerrada. */ } }); voices = [];
    document.querySelectorAll('.degree-button.playing').forEach(button => button.classList.remove('playing'));
    instrument.classList.remove('is-playing'); $('parar').disabled = true;
    if (resetMessage) message(idleMessage);
  }
  async function prepareAudio() {
    if (!context) {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) throw new Error('Este navegador não oferece reprodução de áudio. Experimente um navegador atualizado.');
      context = new Audio();
      master = context.createGain(); master.gain.value = 0.6; master.connect(context.destination);
      const real = new Float32Array(9), imaginary = new Float32Array([0, 1, .4, .2, .11, .065, .04, .02, .01]);
      waveform = context.createPeriodicWave(real, imaginary);
    }
    if (context.state !== 'running') await context.resume();
    if (context.state !== 'running') throw new Error('Não foi possível iniciar o som. Toque novamente para tentar.');
  }
  // Notas isoladas de estudo: afinação igual à dos MIDI originais, com timbre sintetizado.
  function sound(midi, duration) {
    const start = context.currentTime;
    const oscillator = context.createOscillator(), envelope = context.createGain();
    oscillator.setPeriodicWave(waveform);
    oscillator.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(.32, start + .008);
    envelope.gain.exponentialRampToValueAtTime(.08, start + Math.min(.18, duration * .5));
    envelope.gain.exponentialRampToValueAtTime(.0001, start + duration);
    oscillator.connect(envelope); envelope.connect(master);
    voices.push(oscillator);
    oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect(); voices = voices.filter(voice => voice !== oscillator); };
    oscillator.start(start); oscillator.stop(start + duration + .03);
  }
  function selectNote(index, playing) {
    selected = index;
    document.querySelectorAll('.degree-button').forEach(button => {
      const active = Number(button.dataset.index) === index;
      button.classList.toggle('selected', active); button.classList.toggle('playing', active && playing);
      button.setAttribute('aria-pressed', String(active));
    });
    const note = notes[index];
    $('nota-atual').replaceChildren(document.createTextNode(showNotes.checked ? note.note : 'Grau ' + note.roman));
    const name = document.createElement('span'); name.textContent = note.roman + ' · ' + note.name;
    $('nota-atual').append(name);
    $('nota-descricao').textContent = index > 0 && note.degree === 0 ? 'A tônica retorna em uma oitava mais aguda. Compare com o primeiro grau.' : note.description;
  }
  function render() {
    notes = music.scale(keySelect.value);
    const key = music.keys.find(key => key.id === keySelect.value);
    $('armadura').textContent = music.signatureText(key.signature);
    $('escala-titulo').textContent = key.label;
    $('segunda-oitava').hidden = !twoOctaves.checked;
    instrument.classList.toggle('notes-hidden', !showNotes.checked);
    for (const [id, entries] of [['graus-base', notes.slice(0, 8)], ['graus-acima', notes.slice(8)]]) {
      $(id).replaceChildren(...entries.map(note => {
        const button = document.createElement('button'); button.type = 'button'; button.dataset.index = note.index;
        button.className = 'degree-button' + (note.degree === 0 ? ' tonic' : '');
        button.setAttribute('aria-label', accessibleName(note));
        const roman = document.createElement('span'); roman.className = 'roman'; roman.textContent = note.roman;
        const name = document.createElement('span'); name.className = 'note-name'; name.textContent = note.note;
        const number = document.createElement('span'); number.className = 'degree-number'; number.textContent = (note.index === 7 || note.index === 14 ? 8 : note.degree + 1) + 'º grau';
        button.append(roman, name, number); button.addEventListener('click', () => play([note.index], false)); return button;
      }));
    }
    if (!twoOctaves.checked && selected > 7) selected = 0;
    selectNote(selected, false); $('bpm').textContent = tempo.value;
    tempo.setAttribute('aria-valuetext', tempo.value + ' batidas por minuto');
  }
  function accessibleName(note) {
    return note.roman + ', ' + note.name + (showNotes.checked ? ', ' + note.note.replace('♯', 'sustenido').replace('♭', 'bemol') : '') + (note.index >= 7 ? ', oitava acima' : '') + '. Ouvir';
  }
  async function play(sequence, fullScale) {
    stop(false);
    const token = generation;
    try {
      await prepareAudio();
      if (generation !== token) return;
      const beat = 60 / Number(tempo.value), duration = fullScale ? beat * .87 : 1.1;
      $('parar').disabled = false; instrument.classList.add('is-playing');
      message(fullScale ? 'Ouvindo ' + $('escala-titulo').textContent.toLowerCase() + '. Cante junto.' : 'Ouça e compare com os outros graus.');
      function step(position) {
        if (generation !== token) return;
        selectNote(sequence[position], true); sound(notes[sequence[position]].midi, duration);
        if (position < sequence.length - 1) timers.push(setTimeout(() => step(position + 1), beat * 1000));
        else timers.push(setTimeout(() => { if (generation === token) stop(); }, (duration + .05) * 1000));
      }
      step(0);
    } catch (error) {
      if (generation === token) { stop(false); message(error.message || 'Não foi possível reproduzir o som. Toque novamente para tentar.', true); }
    }
  }
  keySelect.addEventListener('change', () => { stop(); selected = 0; render(); save(); });
  twoOctaves.addEventListener('change', () => { stop(); render(); save(); });
  showNotes.addEventListener('change', () => {
    instrument.classList.toggle('notes-hidden', !showNotes.checked);
    document.querySelectorAll('.degree-button').forEach(button => button.setAttribute('aria-label', accessibleName(notes[Number(button.dataset.index)])));
    const wasPlaying = instrument.classList.contains('is-playing'); selectNote(selected, wasPlaying); save();
  });
  tempo.addEventListener('input', () => { stop(); $('bpm').textContent = tempo.value; tempo.setAttribute('aria-valuetext', tempo.value + ' batidas por minuto'); save(); });
  $('direcao').addEventListener('change', () => { stop(); save(); });
  $('ouvir-escala').addEventListener('click', () => play(music.sequence($('direcao').value, twoOctaves.checked), true));
  $('ouvir-tonica').addEventListener('click', () => play([0], false));
  $('parar').addEventListener('click', () => stop());
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') { stop(); return; }
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat || /^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName) || event.target.isContentEditable) return;
    if (/^[1-8]$/.test(event.key)) { event.preventDefault(); play([Number(event.key) - 1], false); }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  window.addEventListener('pagehide', () => stop());
  render();
})();
