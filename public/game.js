let socket = io();
let myPlayer, otherPlayers = {}, bulletGroup, isGameActive = false;
let myName = "", myScore = 0, opponentScore = 0, roundSquares = [];
let roundHistory = []; 
let selectedColor = null;
let isReady = false;

const ui = {
    container: document.getElementById('ui-container'),
    login: document.getElementById('login-screen'),
    lobby: document.getElementById('lobby-screen'),
    waiting: document.getElementById('waiting-screen'),
    request: document.getElementById('request-screen'),
    charSelect: document.getElementById('char-select-screen'), 
    result: document.getElementById('result-screen'),
    esc: document.getElementById('esc-menu'),
    onlinePlayers: document.getElementById('online-players-div')
};

function switchScreen(activeScreen) {
    // Önce istisnasız tüm ekranları gizle
    ui.login.classList.add('hidden');
    ui.lobby.classList.add('hidden');
    ui.waiting.classList.add('hidden');
    ui.request.classList.add('hidden');
    ui.charSelect.classList.add('hidden'); 
    ui.result.classList.add('hidden');

    // Sonra sadece isteneni aç
    if (activeScreen) {
        ui.container.classList.remove('hidden');
        activeScreen.classList.remove('hidden');
    } else {
        ui.container.classList.add('hidden'); 
    }
}

document.getElementById('join-btn').onclick = () => {
    myName = document.getElementById('username-input').value.trim();
    if (myName) { switchScreen(ui.lobby); socket.emit('setPlayerName', myName); }
};

socket.on('lobbyUpdate', (data) => {
    ui.onlinePlayers.innerHTML = '';
    Object.keys(data).forEach(id => {
        if (data[id].name !== "Anonim" && data[id].room === "lobby" && id !== socket.id) {
            let div = document.createElement('div');
            div.className = 'player-item';
            div.innerText = "• " + data[id].name;
            div.onclick = () => { socket.emit('sendDuelRequest', data[id].name); switchScreen(ui.waiting); };
            ui.onlinePlayers.appendChild(div);
        }
    });
});

document.getElementById('vs-btn').onclick = () => {
    let t = document.getElementById('target-player-input').value.trim();
    if(t) { socket.emit('sendDuelRequest', t); switchScreen(ui.waiting); }
};

socket.on('duelRequestReceived', (name) => { document.getElementById('challenger-name').innerText = name; switchScreen(ui.request); });
document.getElementById('accept-btn').onclick = () => socket.emit('duelResponse', { accept: true, challengerName: document.getElementById('challenger-name').innerText });
document.getElementById('decline-btn').onclick = () => { socket.emit('duelResponse', { accept: false, challengerName: document.getElementById('challenger-name').innerText }); switchScreen(ui.lobby); };
socket.on('duelDeclined', (m) => { alert(m); switchScreen(ui.lobby); });
document.getElementById('return-lobby-btn').onclick = () => { switchScreen(ui.lobby); socket.emit('returnToLobby'); };


socket.on('charSelectStart', () => {
    switchScreen(ui.charSelect);
    isReady = false;
    selectedColor = null;
    
    document.getElementById('ready-btn').disabled = true;
    document.getElementById('ready-btn').classList.add('btn-disabled');
    document.getElementById('char-status-msg').innerText = "Bir renk seç ve Hazır'a tıkla";
    document.getElementById('char-timer').innerText = "30";
    
    document.querySelectorAll('.char-box').forEach(b => { b.classList.remove('selected', 'locked'); });
});

document.querySelectorAll('.char-box').forEach(box => {
    box.onclick = () => {
        if (isReady || box.classList.contains('locked')) return;
        
        document.querySelectorAll('.char-box').forEach(b => b.classList.remove('selected'));
        box.classList.add('selected');
        selectedColor = parseInt(box.dataset.color, 16); 
        
        document.getElementById('ready-btn').disabled = false;
        document.getElementById('ready-btn').classList.remove('btn-disabled');
    };
});

document.getElementById('ready-btn').onclick = () => {
    if (selectedColor !== null) {
        isReady = true;
        document.getElementById('ready-btn').disabled = true;
        document.getElementById('ready-btn').classList.add('btn-disabled');
        document.getElementById('char-status-msg').innerText = "Rakibin seçimi bekleniyor...";
        socket.emit('lockCharacter', selectedColor); 
    }
};

socket.on('charTimerUpdate', (time) => document.getElementById('char-timer').innerText = time);

socket.on('opponentLockedChar', (colorNum) => {
    document.querySelectorAll('.char-box').forEach(box => {
        if (parseInt(box.dataset.color, 16) === colorNum) {
            box.classList.add('locked');
            if (selectedColor === colorNum && !isReady) {
                box.classList.remove('selected');
                selectedColor = null;
                document.getElementById('ready-btn').disabled = true;
                document.getElementById('ready-btn').classList.add('btn-disabled');
            }
        }
    });
});


socket.on('duelStart', (data) => {
    switchScreen(null); 
    isGameActive = true;
    roundHistory = []; 
    updateRoundVisuals();
    startMatch(data);
});

socket.on('roundEnd', (data) => {
    if(data.winnerId === socket.id) myScore++; else opponentScore++;
    
    // HATA ÇÖZÜMÜ: Eğer sunucudan bir sızıntı olursa diye yedeği (fallback) devreye sokuyoruz
    let wColor = data.winnerColor;
    if (wColor === undefined || wColor === null) {
        wColor = (data.winnerId === socket.id) ? myPlayer.originalColor : otherPlayers[data.winnerId].originalColor;
    }
    
    roundHistory.push(wColor);
    updateRoundVisuals();
    startMatch(data.players); 
});

socket.on('matchEnd', (data) => {
    isGameActive = false;
    ui.esc.classList.add('hidden'); 
    switchScreen(ui.result); 
    document.getElementById('result-title').innerText = data.win ? "KAZANDIN!" : "KAYBETTİN!";
    document.getElementById('result-title').style.color = data.win ? "#00ff00" : "#ff0000";
});

window.onkeydown = (e) => { if(e.key === "Escape" && isGameActive) ui.esc.classList.toggle('hidden'); };
document.getElementById('resume-btn').onclick = () => ui.esc.classList.add('hidden');
document.getElementById('surrender-btn').onclick = () => { socket.emit('surrender'); ui.esc.classList.add('hidden'); };

function startMatch(arenaPlayers) {
    let scene = game.scene.scenes[0];
    if(!scene.keyE) scene.keyE = scene.input.keyboard.addKey('E');
    
    hpText.setText('CAN: 100'); hpText.setFill('#00ff00');
    normalAmmo = 6; normalReloadTimer = 0;
    if(ammoBarFill) ammoBarFill.width = 120;
    if(ammoText) ammoText.setText('Mermi: 6/6');
    isUltiReady = true; ultiTimer = 0;
    if(ultiBarFill) ultiBarFill.width = 120;
    if(ultiText) ultiText.setText('Ulti: HAZIR (E)');

    if(myPlayer) { myPlayer.destroy(); myPlayer.nameText.destroy(); }
    Object.keys(otherPlayers).forEach(id => { otherPlayers[id].destroy(); otherPlayers[id].nameText.destroy(); });
    otherPlayers = {};
    
    Object.keys(arenaPlayers).forEach(id => {
        if (id === socket.id) addPlayer(scene, arenaPlayers[id]);
        else addOtherPlayer(scene, arenaPlayers[id]);
    });
}

function updateRoundVisuals() {
    roundSquares.forEach(s => s.destroy());
    roundSquares = [];
    let scene = game.scene.scenes[0];
    
    for(let i=0; i<3; i++) {
        // HATA ÇÖZÜMÜ: Kutuyu tamamen renksiz (saydam) oluştur. Sadece beyaz çerçevesi olsun.
        let s = scene.add.rectangle(400 + (i-1)*40, 30, 30, 30).setScrollFactor(0);
        s.setStrokeStyle(2, 0xffffff);
        
        // Eğer bu raunt oynandıysa, içini kazanan oyuncunun rengiyle doldur!
        if (i < roundHistory.length && roundHistory[i] !== undefined) {
            s.setFillStyle(roundHistory[i]);
        }
        
        roundSquares.push(s);
    }
}

let hpText, ammoText, ammoBarFill, ultiText, ultiBarFill;
let normalAmmo = 6, normalReloadTimer = 0, isUltiReady = true, ultiTimer = 0;

const game = new Phaser.Game({
    type: Phaser.AUTO, width: 800, height: 600, backgroundColor: '#2d2d2d', parent: 'game-container',
    physics: { default: 'arcade' },
    scene: { create: create, update: update }
});

function create() {
    this.input.keyboard.disableGlobalCapture();
    bulletGroup = this.physics.add.group();
    
    hpText = this.add.text(16, 16, 'CAN: 100', { fontSize: '24px', fill: '#00ff00', fontStyle: 'bold' });
    ammoText = this.add.text(16, 50, 'Mermi: 6/6', { fontSize: '16px', fill: '#ffffff' });
    this.add.rectangle(16, 70, 120, 10, 0x555555).setOrigin(0,0);
    ammoBarFill = this.add.rectangle(16, 70, 120, 10, 0x00ff00).setOrigin(0,0);
    for (let i = 1; i < 6; i++) this.add.rectangle(16 + (i * 20), 70, 2, 10, 0x2d2d2d).setOrigin(0, 0);

    ultiText = this.add.text(16, 95, 'Ulti: HAZIR (E)', { fontSize: '16px', fill: '#ffff00' });
    this.add.rectangle(16, 115, 120, 10, 0x555555).setOrigin(0,0);
    ultiBarFill = this.add.rectangle(16, 115, 120, 10, 0xffff00).setOrigin(0,0);
    
    this.input.on('pointerdown', (p) => { 
        if(isGameActive && p.leftButtonDown() && normalAmmo > 0) { 
            normalAmmo--; ammoText.setText('Mermi: ' + normalAmmo + '/6'); fireBullet(this, 'normal'); 
        }
    });

    socket.on('playerMoved', (p) => { 
        if(otherPlayers[p.playerId]) { 
            otherPlayers[p.playerId].setPosition(p.x, p.y); 
            otherPlayers[p.playerId].rotation = p.rotation; 
            otherPlayers[p.playerId].nameText.setPosition(p.x, p.y-30); 
        }
    });
    
    socket.on('playerShot', (d) => spawnBullet(this, d));
    socket.on('healthUpdate', (d) => { if(d.id === socket.id) { hpText.setText('CAN: '+d.hp); myPlayer.fillColor = 0xffffff; setTimeout(()=>myPlayer.fillColor=myPlayer.originalColor,100); } else if(otherPlayers[d.id]) { otherPlayers[d.id].fillColor=0xffffff; setTimeout(()=>otherPlayers[d.id].fillColor=otherPlayers[d.id].originalColor,100); }});
}

function update(time, delta) {
    if (!isGameActive) return;
    
    if (normalAmmo < 6) { 
        normalReloadTimer += delta; 
        if(normalReloadTimer >= 2000) { normalAmmo++; normalReloadTimer -= 2000; ammoText.setText('Mermi: ' + normalAmmo + '/6'); } 
        ammoBarFill.width = (normalAmmo * 20) + (normalReloadTimer/2000 * 20); 
    } else {
        ammoBarFill.width = 120; normalReloadTimer = 0;
    }

    if (!isUltiReady) { ultiTimer += delta; ultiBarFill.width = (ultiTimer/30000)*120; if(ultiTimer >= 30000) isUltiReady = true; }
    
    if (myPlayer && myPlayer.body) {
        let pointer = this.input.activePointer;
        let distance = Phaser.Math.Distance.Between(myPlayer.x, myPlayer.y, pointer.x, pointer.y);
        myPlayer.rotation = Phaser.Math.Angle.Between(myPlayer.x, myPlayer.y, pointer.x, pointer.y);

        if (distance > 15) this.physics.moveToObject(myPlayer, pointer, 100);
        else myPlayer.body.setVelocity(0);

        if (this.keyE && Phaser.Input.Keyboard.JustDown(this.keyE) && isUltiReady) { isUltiReady = false; ultiTimer = 0; fireBullet(this, 'ulti'); }
        
        myPlayer.nameText.setPosition(myPlayer.x, myPlayer.y - 30);
        
        let x = Math.round(myPlayer.x); let y = Math.round(myPlayer.y); let r = myPlayer.rotation.toFixed(2);
        if (!myPlayer.oldPos || x !== myPlayer.oldPos.x || y !== myPlayer.oldPos.y || r !== myPlayer.oldPos.r) {
            socket.emit('playerMovement', { x: myPlayer.x, y: myPlayer.y, rotation: myPlayer.rotation });
            myPlayer.oldPos = { x: x, y: y, r: r };
        }
    }
}

function fireBullet(s, t) {
    let opp = Object.values(otherPlayers)[0];
    let ang = opp ? Phaser.Math.Angle.Between(myPlayer.x, myPlayer.y, opp.x, opp.y) : Phaser.Math.Angle.Between(myPlayer.x, myPlayer.y, s.input.x, s.input.y);
    socket.emit('shoot', { x: myPlayer.x, y: myPlayer.y, angle: ang, type: t, playerId: socket.id });
    spawnBullet(s, { x: myPlayer.x, y: myPlayer.y, angle: ang, type: t, playerId: socket.id });
}

function spawnBullet(s, d) {
    let b = s.add.circle(d.x, d.y, d.type==='ulti'?15:6, d.type==='ulti'?0xffff00:0x00ff00);
    s.physics.add.existing(b);
    bulletGroup.add(b);
    b.shooterId = d.playerId; b.type = d.type;
    s.physics.velocityFromRotation(d.angle, d.type==='ulti'?800:400, b.body.velocity);
    s.time.delayedCall(2000, () => b.destroy());
}

function addPlayer(s, p) {
    let pColor = p.color || 0xffffff;
    myPlayer = s.add.rectangle(p.x, p.y, 40, 40, pColor);
    myPlayer.setStrokeStyle(2, 0xffffff); 
    myPlayer.originalColor = pColor; 
    
    s.physics.add.existing(myPlayer);
    myPlayer.body.setCollideWorldBounds(true);
    myPlayer.nameText = s.add.text(p.x, p.y-30, p.name, { fontSize:'14px', fill:'#fff' }).setOrigin(0.5);
    s.physics.add.overlap(myPlayer, bulletGroup, (pl, bu) => { if(bu.shooterId !== socket.id) { bu.destroy(); socket.emit('playerHit', bu.type==='ulti'?40:10); }});
}

function addOtherPlayer(s, p) {
    let pColor = p.color || 0xffffff;
    let op = s.add.rectangle(p.x, p.y, 40, 40, pColor);
    op.setStrokeStyle(2, 0xffffff); 
    op.originalColor = pColor;
    
    op.nameText = s.add.text(p.x, p.y-30, p.name, { fontSize:'14px', fill:'#fff' }).setOrigin(0.5);
    otherPlayers[p.playerId] = op;
}