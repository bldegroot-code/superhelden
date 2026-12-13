// Instellingen van je site. Deze gegevens zijn niet geheim:
// de beveiliging zit in de Firestore-regels (firestore.rules).

export const FIREBASE = {
  apiKey: 'AIzaSyC7AE-v316yqvUkGPQQr_LMOIfy2MEDbks',
  authDomain: 'superhero-79e98.firebaseapp.com',
  projectId: 'superhero-79e98',
  storageBucket: 'superhero-79e98.firebasestorage.app',
  messagingSenderId: '395216201080',
  appId: '1:395216201080:web:760ad0dd4290bcd2ae148d',
};

// Alleen dit account mag de site gebruiken en bewerken.
export const BEHEERDER = 'bldegroot@gmail.com';

// TMDb (posters, trailers, cast, speelduur)
export const TMDB_KEY = '6b9bb03b7505f35dd03824b72c8d255d';

// Keuzelijsten
export const FORMATEN = ['DVD', 'Blu-ray', '4K UHD', 'Steelbook', 'Digitaal'];
export const TYPES = { film: 'Film', serie: 'Serie', animatieserie: 'Animatieserie', special: 'Special' };
