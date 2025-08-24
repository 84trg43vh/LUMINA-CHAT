// Configuração do Firebase (substitua com suas credenciais)
const firebaseConfig = {
  apiKey: "AIzaSyDNpHIUA_-INr8xakuau4lzOlw0EYzp6Ho",
  authDomain: "luminaluxcodeweb.firebaseapp.com",
  databaseURL: "https://luminaluxcodeweb-default-rtdb.firebaseio.com",
  projectId: "luminaluxcodeweb",
  storageBucket: "luminaluxcodeweb.firebasestorage.app",
  messagingSenderId: "983060627974",
  appId: "1:983060627974:web:a6f2e86744f5bf364fb987"
};

// Inicializa o Firebase
firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();
const auth = firebase.auth();

// Elementos da UI
const messagesContainer = document.getElementById('messagesContainer');
const messageInput = document.getElementById('messageInput');
const sendBtn = document.getElementById('sendBtn');
const contactsList = document.getElementById('contactsList');
const userAvatar = document.getElementById('avatarImg');
const usernameDisplay = document.getElementById('usernameDisplay');
const partnerName = document.getElementById('partnerName');
const partnerAvatar = document.getElementById('partnerAvatar');
const partnerStatus = document.getElementById('partnerStatus');
const partnerStatusText = document.getElementById('partnerStatusText');
const menuBtn = document.getElementById('menuBtn');
const searchInput = document.querySelector('.search-bar input');

// Estado do chat
let currentUser = null;
let currentChat = null;
let users = {};
let unsubscribeMessages = null;

// Inicialização
auth.onAuthStateChanged(user => {
  if (user) {
    currentUser = user;
    loadUserData();
    loadContacts();
    setupPresence();
  } else {
    window.location.href = '../html/login.html';
  }
});

// Carrega dados do usuário
function loadUserData() {
  userAvatar.src = currentUser.photoURL || `https://ui-avatars.com/api/?name=${encodeURIComponent(currentUser.displayName || currentUser.email)}&background=6b66ff&color=fff`;
  usernameDisplay.textContent = currentUser.displayName || currentUser.email.split('@')[0];
}

// Configura monitoramento de presença
function setupPresence() {
  const presenceRef = db.collection('presence').doc(currentUser.uid);

  // Define o usuário como online imediatamente e atualiza em foco/blur
  presenceRef.set({
    status: 'online',
    lastChanged: firebase.firestore.FieldValue.serverTimestamp()
  }, { merge: true });

  window.addEventListener('focus', () => {
    presenceRef.set({
      status: 'online',
      lastChanged: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
  });

  window.addEventListener('blur', () => {
    presenceRef.set({
      status: 'away',
      lastChanged: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
  });

  // Opcional: monitorar conexão (Firestore não tem onDisconnect, para isso usa Realtime DB)
  // Você pode tentar ativar a rede aqui, mas não precisa chamar disableNetwork() depois
  firebase.firestore().enableNetwork();
}

// Carrega lista de contatos
function loadContacts() {
  db.collection('users').onSnapshot(snapshot => {
    contactsList.innerHTML = '';
    users = {}; // limpa o objeto users para não acumular dados antigos
    snapshot.forEach(doc => {
      if (doc.id !== currentUser.uid) {
        users[doc.id] = doc.data();
        renderContact(doc.id, doc.data());
      }
    });
  });

  // Monitora status dos contatos
  db.collection('presence').onSnapshot(snapshot => {
    snapshot.docChanges().forEach(change => {
      const userId = change.doc.id;
      const status = change.doc.data().status;

      if (users[userId]) {
        const statusElement = document.querySelector(`.contact[data-id="${userId}"] .online-status`);
        if (statusElement) {
          statusElement.className = 'online-status';
          statusElement.classList.add(status === 'online' ? 'online' : 'offline');
        }
        // Se estiver com o chat aberto, atualiza o status do parceiro
        if (currentChat === userId) {
          partnerStatus.className = 'online-status';
          partnerStatus.classList.add(status === 'online' ? 'online' : 'offline');
          partnerStatusText.textContent = status === 'online' ? 'online' : 'offline';
          partnerStatusText.className = status === 'online' ? 'online' : 'offline';
        }
      }
    });
  });
}

// Renderiza um contato na lista
function renderContact(userId, userData) {
  const contact = document.createElement('div');
  contact.className = 'contact';
  contact.dataset.id = userId;

  contact.innerHTML = `
    <div class="avatar small">
      <img src="${userData.photoURL || `https://ui-avatars.com/api/?name=${encodeURIComponent(userData.displayName)}&background=6b66ff&color=fff`}" alt="${userData.displayName}">
      <span class="online-status offline"></span>
    </div>
    <div class="contact-info">
      <h4>${userData.displayName}</h4>
      <p>Clique para iniciar conversa</p>
    </div>
  `;

  contact.addEventListener('click', () => openChat(userId, userData));
  contactsList.appendChild(contact);
}

// Filtra contatos pela busca
searchInput.addEventListener('input', () => {
  const term = searchInput.value.toLowerCase();
  document.querySelectorAll('.contact').forEach(contact => {
    const name = contact.querySelector('h4').textContent.toLowerCase();
    contact.style.display = name.includes(term) ? '' : 'none';
  });
});

// Abre um chat com um usuário
function openChat(userId, userData) {
  if (unsubscribeMessages) unsubscribeMessages();

  currentChat = userId;
  partnerName.textContent = userData.displayName;
  partnerAvatar.src = userData.photoURL || `https://ui-avatars.com/api/?name=${encodeURIComponent(userData.displayName)}&background=6b66ff&color=fff`;

  // Verifica status do parceiro
  db.collection('presence').doc(userId).get().then(doc => {
    if (doc.exists) {
      const status = doc.data().status;
      partnerStatus.className = 'online-status';
      partnerStatus.classList.add(status === 'online' ? 'online' : 'offline');
      partnerStatusText.textContent = status === 'online' ? 'online' : 'offline';
      partnerStatusText.className = status === 'online' ? 'online' : 'offline';
    }
  });

  // Carrega mensagens entre os dois usuários
  messagesContainer.innerHTML = '';

  unsubscribeMessages = db.collection('messages')
    .where('participants', 'array-contains', currentUser.uid)
    .orderBy('timestamp')
    .onSnapshot(snapshot => {
      snapshot.docChanges().forEach(change => {
        if (change.type === 'added') {
          const message = change.doc.data();
          // Só mostra mensagens entre os dois participantes
          if (message.participants.includes(currentChat)) {
            renderMessage(message);
          }
        }
      });
      scrollToBottom();
    });
}

// Renderiza uma mensagem
function renderMessage(message) {
  const isReceived = message.sender !== currentUser.uid;
  const messageElement = document.createElement('div');
  messageElement.className = `message ${isReceived ? 'received' : 'sent'}`;

  const timestamp = message.timestamp?.toDate() || new Date();
  const timeString = timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  messageElement.innerHTML = `
    <div class="message-content">${message.text}</div>
    <div class="message-time">${timeString}</div>
  `;

  messagesContainer.appendChild(messageElement);
  scrollToBottom();
}

// Envia mensagem
function sendMessage() {
  if (!currentChat) {
    alert('Selecione um contato para conversar.');
    return;
  }

  const text = messageInput.value.trim();
  if (text === '') return;

  const message = {
    text,
    sender: currentUser.uid,
    participants: [currentUser.uid, currentChat],
    timestamp: firebase.firestore.FieldValue.serverTimestamp()
  };

  db.collection('messages').add(message)
    .then(() => {
      messageInput.value = '';
    })
    .catch(error => {
      console.error('Erro ao enviar mensagem:', error);
    });
}

// Rola para a última mensagem
function scrollToBottom() {
  messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

// Event Listeners
sendBtn.addEventListener('click', sendMessage);
messageInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') sendMessage();
});

menuBtn.addEventListener('click', () => {
  document.querySelector('.sidebar').classList.toggle('active');
});

// Garante que o Firestore está online (não desliga a rede)
firebase.firestore().enableNetwork();
