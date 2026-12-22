// Desarrollo (ng serve / ng build --configuration development).
export const environment = {
  production: false,
  gatewayBaseUrl: 'http://localhost:8000',
  // Restringida por referrer a http://localhost:4200/* y :4301/* — ver environment.ts.
  googleMapsApiKey: 'AIzaSyDqns-MOSzBzdAq1J4si7OiaRbHiDTCH94',
  // Certificado «Web Push» (clave pública) de Firebase Cloud Messaging. Vacía = no se ofrecen los avisos del navegador.
  webPushKey: 'BPZDuZ-WX_nzddNufqw7-tepP_HpWuu4Js2wQnOpKBJbOngf64TJCs4SB8J0hRph3cq9SVj2h1da2g37pTq9yqU',
  firebase: {
    apiKey: 'AIzaSyDSm_NM4QShVmIhd_5SpJT2WG9tz4h6LLQ',
    authDomain: 'motoya-form.firebaseapp.com',
    projectId: 'motoya-form',
    storageBucket: 'motoya-form.appspot.com',
    messagingSenderId: '26647667439',
    appId: '1:26647667439:web:388dce55f64aac6115f11a',
    measurementId: 'G-9WCRJ5KVH6'
  }
};
