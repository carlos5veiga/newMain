/* Teoria musical independente da interface; também pode ser verificada com Node. */
(function (root) {
  'use strict';
  const letters = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  const natural = [0, 2, 4, 5, 7, 9, 11];
  const solfege = ['Dó', 'Ré', 'Mi', 'Fá', 'Sol', 'Lá', 'Si'];
  const intervals = [0, 2, 4, 5, 7, 9, 11];
  const romans = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
  const names = ['Tônica', 'Supertônica', 'Mediante', 'Subdominante', 'Dominante', 'Superdominante', 'Sensível'];
  const descriptions = [
    'O ponto de repouso da escala. Comece por aqui e volte quando quiser.',
    'Um passo acima da tônica. Compare o som do II com o som do I.',
    'Forma uma terça maior com a tônica. Ouça a distância entre I e III.',
    'Está um semitom acima do III. Experimente cantar III–IV–III.',
    'Forma uma quinta justa com a tônica. Alterne entre I e V.',
    'Está um tom acima do V. Cante V–VI e volte para a tônica.',
    'Está um semitom abaixo da próxima tônica. Ouça a aproximação VII–VIII.'
  ];
  const keys = [
    ['C', 'Dó maior', 0, 0], ['G', 'Sol maior', 7, 1], ['D', 'Ré maior', 2, 2],
    ['A', 'Lá maior', 9, 3], ['E', 'Mi maior', 4, 4], ['B', 'Si maior', 11, 5],
    ['F#', 'Fá ♯ maior', 6, 6], ['C#', 'Dó ♯ maior', 1, 7],
    ['F', 'Fá maior', 5, -1], ['Bb', 'Si ♭ maior', 10, -2], ['Eb', 'Mi ♭ maior', 3, -3],
    ['Ab', 'Lá ♭ maior', 8, -4], ['Db', 'Ré ♭ maior', 1, -5], ['Gb', 'Sol ♭ maior', 6, -6],
    ['Cb', 'Dó ♭ maior', 11, -7]
  ].map(([id, label, pitchClass, signature]) => ({id, label, pitchClass, signature}));
  function scale(id) {
    const key = keys.find(item => item.id === id);
    if (!key) throw new RangeError('Tonalidade desconhecida: ' + id);
    const start = letters.indexOf(id[0]);
    // Os 36 MIDI fornecidos cobrem Ré3–Dó♯6. Mantemos todas as notas nesse registro.
    const tonic = key.pitchClass < 2 ? 60 + key.pitchClass : 48 + key.pitchClass;
    return Array.from({length: 15}, (_, index) => {
      const degree = index % 7;
      const letter = (start + degree) % 7;
      const pitchClass = (key.pitchClass + intervals[degree]) % 12;
      const difference = (pitchClass - natural[letter] + 18) % 12 - 6;
      const accidental = difference === 1 ? '♯' : difference === -1 ? '♭' : '';
      return {
        index, degree, roman: index === 7 || index === 14 ? 'VIII' : romans[degree],
        name: names[degree], note: solfege[letter] + (accidental ? ' ' + accidental : ''),
        letter: letters[letter], accidental, pitchClass,
        midi: tonic + intervals[degree] + 12 * Math.floor(index / 7),
        description: descriptions[degree]
      };
    });
  }
  function signatureText(signature) {
    if (!signature) return 'Nenhuma alteração';
    const count = Math.abs(signature);
    return count + ' ' + (signature > 0 ? (count === 1 ? 'sustenido' : 'sustenidos') : (count === 1 ? 'bemol' : 'bemóis'));
  }
  function sequence(direction, twoOctaves) {
    const ascending = Array.from({length: twoOctaves ? 15 : 8}, (_, i) => i);
    if (direction === 'down') return ascending.reverse();
    if (direction === 'both') return ascending.concat(ascending.slice(0, -1).reverse());
    return ascending;
  }
  const api = {keys, names, romans, descriptions, scale, signatureText, sequence};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MajorScale = api;
})(typeof window !== 'undefined' ? window : globalThis);
