// Recibe los avisos del portal cuando la pestaña no está a la vista (o está cerrada con el navegador abierto).
// Los avisos que muestra la propia página (con el portal abierto) se abren desde aquí; los de fondo los abre FCM con su enlace.
self.addEventListener('notificationclick', (event) => {
  const enlace = event.notification.data && event.notification.data.enlace;
  if (!enlace) return;
  event.notification.close();
  event.waitUntil(clients.openWindow(enlace));
});

importScripts('https://www.gstatic.com/firebasejs/11.10.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/11.10.0/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: 'AIzaSyDSm_NM4QShVmIhd_5SpJT2WG9tz4h6LLQ',
  projectId: 'motoya-form',
  messagingSenderId: '26647667439',
  appId: '1:26647667439:web:388dce55f64aac6115f11a'
});
firebase.messaging();
