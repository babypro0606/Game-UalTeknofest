const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

const players = {};
const duelRooms = {}; 
const availableColors = [0x0088ff, 0xff0000, 0x00ff00, 0xffff00, 0x9d4edd]; 

io.on('connection', (socket) => {
    players[socket.id] = { playerId: socket.id, name: "Anonim", room: "lobby", hp: 100, x: 0, y: 0, rotation: 0, score: 0, color: null };
    socket.join("lobby");

    socket.on('setPlayerName', (playerName) => {
        players[socket.id].name = playerName;
        io.emit('lobbyUpdate', players);
    });

    socket.on('sendDuelRequest', (targetName) => {
        let targetId = Object.keys(players).find(id => players[id].name === targetName && players[id].room === "lobby" && id !== socket.id);
        if (targetId) io.to(targetId).emit('duelRequestReceived', players[socket.id].name);
        else socket.emit('duelDeclined', 'Oyuncu bulunamadı!');
    });

    socket.on('duelResponse', (data) => {
        let challengerId = Object.keys(players).find(id => players[id].name === data.challengerName);
        if (data.accept && challengerId) {
            let roomName = "arena_" + challengerId + "_" + socket.id;
            
            [socket.id, challengerId].forEach(id => {
                let s = io.sockets.sockets.get(id);
                if(s) { s.leave("lobby"); s.join(roomName); }
                players[id].room = roomName;
                players[id].score = 0;
                players[id].hp = 100;
                players[id].color = null; 
            });
            
            players[socket.id].x = 600; players[challengerId].x = 200;
            players[socket.id].y = 300; players[challengerId].y = 300;

            duelRooms[roomName] = {
                timer: 30,
                lockedCount: 0,
                colorsTaken: [],
                interval: setInterval(() => {
                    let r = duelRooms[roomName];
                    if(!r) return;
                    r.timer--;
                    io.to(roomName).emit('charTimerUpdate', r.timer);
                    if(r.timer <= 0) {
                        clearInterval(r.interval);
                        forceStartDuel(roomName); 
                    }
                }, 1000)
            };
            
            io.to(roomName).emit('charSelectStart'); 
            io.emit('lobbyUpdate', players);
        } else if (challengerId) {
            io.to(challengerId).emit('duelDeclined', 'Rakip reddetti!');
        }
    });

    socket.on('lockCharacter', (colorNum) => {
        let p = players[socket.id];
        let r = duelRooms[p.room];
        if(!p || !r) return;

        if(!r.colorsTaken.includes(colorNum)) {
            p.color = colorNum;
            r.colorsTaken.push(colorNum);
            r.lockedCount++;
            
            socket.to(p.room).emit('opponentLockedChar', colorNum);

            if(r.lockedCount >= 2) {
                clearInterval(r.interval);
                forceStartDuel(p.room);
            }
        }
    });

    function forceStartDuel(roomName) {
        let r = duelRooms[roomName];
        if(!r) return;
        
        let roomPlayers = Object.values(players).filter(p => p.room === roomName);
        
        roomPlayers.forEach(p => {
            if(!p.color) {
                let color = availableColors.find(c => !r.colorsTaken.includes(c));
                p.color = color;
                r.colorsTaken.push(color);
            }
        });

        let arenaPlayers = {};
        roomPlayers.forEach(p => arenaPlayers[p.playerId] = p);

        io.to(roomName).emit('duelStart', arenaPlayers); 
        delete duelRooms[roomName];
    }

    socket.on('playerHit', (damage) => {
        let p = players[socket.id];
        if(!p || p.room === "lobby") return;
        p.hp -= damage;
        
        if(p.hp <= 0) {
            let room = p.room;
            let opponentId = Object.keys(players).find(id => players[id].room === room && id !== socket.id);
            if(opponentId) {
                players[opponentId].score++;
                let winnerColor = players[opponentId].color; 

                if(players[opponentId].score >= 2) {
                    io.to(opponentId).emit('matchEnd', { win: true });
                    io.to(socket.id).emit('matchEnd', { win: false });
                } else {
                    p.hp = 100; players[opponentId].hp = 100;
                    p.x = (socket.id === room.split('_')[1]) ? 200 : 600;
                    players[opponentId].x = (opponentId === room.split('_')[1]) ? 200 : 600;
                    
                    let arenaPlayers = {};
                    Object.keys(players).forEach(id => {
                        if(players[id].room === room) arenaPlayers[id] = players[id];
                    });

                    io.to(room).emit('roundEnd', { winnerId: opponentId, winnerColor: winnerColor, players: arenaPlayers });
                }
            }
        } else {
            io.to(p.room).emit('healthUpdate', { id: socket.id, hp: p.hp });
        }
    });

    socket.on('surrender', () => {
        let p = players[socket.id];
        if(!p || p.room === "lobby") return;
        let opponentId = Object.keys(players).find(id => players[id].room === p.room && id !== socket.id);
        if(opponentId) io.to(opponentId).emit('matchEnd', { win: true });
        socket.emit('matchEnd', { win: false });
    });

    socket.on('returnToLobby', () => {
        let p = players[socket.id];
        if(p && p.room !== "lobby") {
            socket.leave(p.room);
            p.room = "lobby";
            p.score = 0; p.hp = 100; p.color = null;
            socket.join("lobby");
            io.emit('lobbyUpdate', players);
        }
    });

    socket.on('playerMovement', (d) => { 
        if(players[socket.id]) { 
            players[socket.id].x = d.x; 
            players[socket.id].y = d.y; 
            players[socket.id].rotation = d.rotation; 
            socket.to(players[socket.id].room).emit('playerMoved', players[socket.id]); 
        }
    });

    socket.on('shoot', (d) => { if(players[socket.id]) socket.to(players[socket.id].room).emit('playerShot', d); });
    
    socket.on('disconnect', () => { 
        let room = players[socket.id] ? players[socket.id].room : null;
        if(room && duelRooms[room]) {
            clearInterval(duelRooms[room].interval);
            delete duelRooms[room];
            io.to(room).emit('duelDeclined', 'Rakip oyundan ayrıldı!'); 
        }
        delete players[socket.id]; 
        io.emit('lobbyUpdate', players); 
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Sunucu çalışıyor: Port ${PORT}`);
});