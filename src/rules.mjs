// Somente palavras inteiras ou sequências de palavras. Contextos e exceções são explícitos.
export const PROFANITY = [
  'merda', 'porra', 'caralho', 'cacete', 'puta', 'puto', 'babaca', 'buceta',
  'foda', 'fodase', 'vsf', 'vt nc', 'vtnc', 'fdp', 'pqp',
  'foda se', 'vai se foder', 'filho da puta', 'filha da puta', 'vai tomar no cu',
  'tomar no cu', 'pau no cu'
];

export const SEXUAL_EXPLICIT = [
  'sexo explícito', 'sexo oral', 'sexo anal', 'fazer sexo agora', 'mande nudes',
  'manda nudes', 'me manda nude', 'me manda nudes', 'me manda foto pelada',
  'me manda foto pelado', 'manda foto nua', 'manda foto nu',
  'manda foto pelada', 'manda foto pelado', 'manda vídeo pornô',
  'bora transar', 'quer transar comigo', 'quer fazer sexo comigo', 'vamos transar',
  'vamos fazer sexo', 'chupa meu pau'
];

export const SEXUAL_REVIEW = [
  'nude', 'nudes', 'pornô', 'pornografia', 'transar', 'transando', 'sexo',
  'masturbação', 'masturbar', 'gozar', 'pelada', 'pelado', 'nua', 'nudez',
  'pênis', 'vagina', 'sêmen', 'ejaculação', 'orgasmo',
  'foto sem roupa', 'fotos sem roupa', 'fotos peladas', 'fotos pelados',
  'fotos nuas', 'fotos nus', 'conteúdo só para adultos', 'conteúdo apenas para adultos'
];

// Uma exceção remove somente a ocorrência do termo na própria frase.
export const SEXUAL_CONTEXT = [
  'sexo biológico', 'sexo masculino', 'sexo feminino', 'sexo do bebê',
  'sexo do paciente', 'sexo do animal', 'educação sexual', 'depois da pelada',
  'jogar uma pelada', 'jogar pelada', 'pelada de futebol', 'gozar férias',
  'gozar de férias', 'fui gozar minhas férias',
  'anatomia da vagina', 'anatomia do pênis', 'câncer de pênis',
  'câncer de vagina', 'parede ficou pelada', 'parede pelada'
];
