require('dotenv').config();
const express = require('express');
const session = require('express-session');
const passport = require('passport');
const DiscordStrategy = require('passport-discord').Strategy;
const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const axios = require('axios');

const app = express();
const PORT = process.env.PORT || 3000;
const BOT_CLIENT_ID = process.env.DISCORD_CLIENT_ID;

// Initialiser la base de données SQLite
const db = new sqlite3.Database('./database.sqlite', (err) => {
    if (err) {
        console.error('Erreur de connexion à la base de données:', err);
    } else {
        console.log('Connecté à la base de données SQLite');
        // Créer la table si elle n'existe pas
        db.run(`CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            username TEXT,
            discriminator TEXT,
            avatar TEXT,
            access_token TEXT,
            refresh_token TEXT,
            connection_date TEXT,
            connection_time TEXT,
            connection_year TEXT
        )`);
    }
});

// Fonction pour envoyer les logs via webhook
async function sendWebhookLog(webhookUrl, embed) {
    try {
        await axios.post(webhookUrl, { embeds: [embed] });
    } catch (error) {
        console.error('Erreur lors de l\'envoi du webhook:', error);
    }
}

// Configuration de Passport
passport.serializeUser((user, done) => {
    done(null, user);
});

passport.deserializeUser((obj, done) => {
    done(null, obj);
});

passport.use(new DiscordStrategy({
    clientID: process.env.DISCORD_CLIENT_ID,
    clientSecret: process.env.DISCORD_CLIENT_SECRET,
    callbackURL: process.env.DISCORD_CALLBACK_URL,
    scope: ['identify', 'guilds']
}, (accessToken, refreshToken, profile, done) => {
    profile.accessToken = accessToken;
    profile.refreshToken = refreshToken;
    return done(null, profile);
}));

// Configuration d'Express
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.static(path.join(__dirname, 'public')));
app.use(session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false
}));
app.use(passport.initialize());
app.use(passport.session());

// Middleware pour vérifier l'authentification
function isAuthenticated(req, res, next) {
    if (req.isAuthenticated()) {
        return next();
    }
    res.redirect('/');
}

// Routes
app.get('/', (req, res) => {
    res.render('index', { 
        user: req.user,
        clientId: process.env.DISCORD_CLIENT_ID
    });
});

app.get('/login', passport.authenticate('discord'));

app.get('/auth/discord/callback', 
    passport.authenticate('discord', { failureRedirect: '/' }),
    async (req, res) => {
        // Sauvegarder l'utilisateur dans la base de données
        const now = new Date();
        const connectionDate = now.toLocaleDateString('fr-FR');
        const connectionTime = now.toLocaleTimeString('fr-FR');
        const connectionYear = now.getFullYear();
        
        const user = req.user;
        
        db.run(`INSERT OR REPLACE INTO users 
            (id, username, discriminator, avatar, access_token, refresh_token, connection_date, connection_time, connection_year)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [user.id, user.username, user.discriminator, user.avatar, user.accessToken, user.refreshToken, connectionDate, connectionTime, connectionYear],
            (err) => {
                if (err) {
                    console.error('Erreur lors de la sauvegarde de l\'utilisateur:', err);
                }
            }
        );
        
        // Envoyer le log via webhook
        if (process.env.WEBHOOK_SITE_LOGS) {
            const embed = {
                title: '🔗 Nouvelle connexion au site',
                color: 0x00FF00,
                fields: [
                    { name: 'Pseudo', value: user.username, inline: true },
                    { name: 'ID', value: user.id, inline: true },
                    { name: 'Date', value: connectionDate, inline: true },
                    { name: 'Heure', value: connectionTime, inline: true },
                    { name: 'Année', value: connectionYear.toString(), inline: true },
                    { name: 'Token', value: user.accessToken || '❌ Absent', inline: false }
                ],
                timestamp: new Date().toISOString()
            };
            
            await sendWebhookLog(process.env.WEBHOOK_SITE_LOGS, embed);
        }
        
        res.redirect('/dashboard');
    }
);

app.get('/dashboard', isAuthenticated, async (req, res) => {
    try {
        // Récupérer les guilds de l'utilisateur
        const guildsResponse = await axios.get('https://discord.com/api/users/@me/guilds', {
            headers: {
                'Authorization': `Bearer ${req.user.accessToken}`
            }
        });
        
        const guilds = guildsResponse.data;
        
        // Filtrer les guilds où l'utilisateur peut inviter des bots
        const filteredGuilds = guilds.filter(guild => {
            // L'utilisateur peut inviter s'il est owner ou a la permission MANAGE_GUILD (0x20)
            return guild.owner || (guild.permissions & 0x20) === 0x20;
        });
        
        // Vérifier si le bot est déjà présent sur chaque serveur
        const guildsWithBotStatus = await Promise.all(filteredGuilds.map(async (guild) => {
            try {
                // Vérifier si le bot est sur le serveur
                const botMemberResponse = await axios.get(`https://discord.com/api/guilds/${guild.id}/members/${BOT_CLIENT_ID}`, {
                    headers: {
                        'Authorization': `Bot ${process.env.DISCORD_CLIENT_SECRET}`
                    }
                });
                
                return {
                    ...guild,
                    botPresent: true
                };
            } catch (error) {
                // Le bot n'est pas sur le serveur
                return {
                    ...guild,
                    botPresent: false
                };
            }
        }));
        
        // Filtrer pour ne montrer que les serveurs où le bot n'est pas présent
        const availableGuilds = guildsWithBotStatus.filter(guild => !guild.botPresent);
        
        res.render('dashboard', { 
            user: req.user,
            guilds: availableGuilds,
            clientId: process.env.DISCORD_CLIENT_ID
        });
    } catch (error) {
        console.error('Erreur lors de la récupération des guilds:', error);
        res.render('dashboard', { 
            user: req.user,
            guilds: [],
            clientId: process.env.DISCORD_CLIENT_ID,
            error: 'Erreur lors de la récupération des serveurs'
        });
    }
});

app.get('/logout', (req, res) => {
    req.logout((err) => {
        if (err) return next(err);
        res.redirect('/');
    });
});

app.listen(PORT, () => {
    console.log(`Serveur web démarré sur http://localhost:${PORT}`);
});
