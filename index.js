const { Client, GatewayIntentBits, EmbedBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const fs = require('fs');
const path = require('path');
const axios = require('axios');

// Charger la configuration
let config = require('./config.json');

// Fonction pour recharger la configuration
function reloadConfig() {
    delete require.cache[require.resolve('./config.json')];
    config = require('./config.json');
}

// Fonction pour sauvegarder la configuration
function saveConfig() {
    fs.writeFileSync('./config.json', JSON.stringify(config, null, 2));
}

// Créer le client Discord
const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildModeration
    ]
});

// Regex pour détecter les liens Discord
const discordLinkRegex = /(?:https?:\/\/)?(?:discord\.(?:gg|io|me|li|com\/invite)|\.gg)\/[a-zA-Z0-9]{2,32}/gi;

// Vérifier si un lien est dans la liste blanche
function isWhitelisted(link) {
    return config.whitelistedLinks.some(whitelisted => 
        link.toLowerCase().includes(whitelisted.toLowerCase())
    );
}

// Formater la durée du mute
function formatDuration(minutes) {
    if (minutes < 60) {
        return `${minutes} minute${minutes > 1 ? 's' : ''}`;
    } else if (minutes < 1440) {
        const hours = Math.floor(minutes / 60);
        return `${hours} heure${hours > 1 ? 's' : ''}`;
    } else {
        const days = Math.floor(minutes / 1440);
        return `${days} jour${days > 1 ? 's' : ''}`;
    }
}

// Stocker les utilisateurs sanctionnés récents
const recentMutes = new Map();

// Envoyer les logs via webhook
async function sendLog(guild, embed, userId = null) {
    // Envoyer via webhook
    if (config.webhookUrl) {
        try {
            await axios.post(config.webhookUrl, { embeds: [embed] });
            console.log('Log envoyé via webhook');
        } catch (error) {
            console.error('Erreur lors de l\'envoi du webhook:', error);
        }
    }
    
    // Envoyer aussi dans le salon logs pour la commande -reponse
    if (config.logChannelId) {
        try {
            const logChannel = await client.channels.fetch(config.logChannelId);
            if (logChannel) {
                const message = await logChannel.send({ embeds: [embed] });
                // Stocker l'ID de l'utilisateur sanctionné avec l'ID du message de log
                if (userId) {
                    recentMutes.set(message.id, userId);
                }
            }
        } catch (error) {
            console.error('Erreur lors de l\'envoi des logs dans le salon:', error);
        }
    }
}

// Quand le bot est prêt
client.once('ready', () => {
    console.log(`Bot connecté en tant que ${client.user.tag}`);
    console.log('Préfixe des commandes : +');
});

// Gestion des messages (commandes + détection de liens)
const PREFIX = '+';

client.on('messageCreate', async message => {
    // Ignorer les messages des bots
    if (message.author.bot) return;
    
    // Vérifier si c'est une commande
    if (message.content.startsWith(PREFIX)) {
        const args = message.content.slice(PREFIX.length).trim().split(/ +/);
        const command = args.shift().toLowerCase();
        
        try {
            switch (command) {
                case 'set-muteduration':
                    // Vérifier les permissions
                    if (!message.member.permissions.has(PermissionFlagsBits.ModerateMembers)) {
                        await message.reply('❌ Vous n\'avez pas la permission d\'utiliser cette commande.');
                        return;
                    }
                    
                    const duration = parseInt(args[0]);
                    if (!duration || duration < 1) {
                        await message.reply('❌ Veuillez fournir une durée valide (en minutes).');
                        return;
                    }
                    
                    config.muteDuration = duration;
                    saveConfig();
                    await message.reply(`✅ Durée du mute définie à ${formatDuration(duration)}`);
                    return;
                    
                case 'set-mutereason':
                    // Vérifier les permissions
                    if (!message.member.permissions.has(PermissionFlagsBits.ModerateMembers)) {
                        await message.reply('❌ Vous n\'avez pas la permission d\'utiliser cette commande.');
                        return;
                    }
                    
                    const reason = args.join(' ');
                    if (!reason) {
                        await message.reply('❌ Veuillez fournir une raison.');
                        return;
                    }
                    
                    config.muteReason = reason;
                    saveConfig();
                    await message.reply(`✅ Raison du mute définie à : "${reason}"`);
                    return;
                    
                case 'add-whitelist':
                    // Vérifier les permissions
                    if (!message.member.permissions.has(PermissionFlagsBits.ModerateMembers)) {
                        await message.reply('❌ Vous n\'avez pas la permission d\'utiliser cette commande.');
                        return;
                    }
                    
                    const linkToAdd = args[0];
                    if (!linkToAdd) {
                        await message.reply('❌ Veuillez fournir un lien.');
                        return;
                    }
                    
                    if (!config.whitelistedLinks.includes(linkToAdd)) {
                        config.whitelistedLinks.push(linkToAdd);
                        saveConfig();
                        await message.reply(`✅ Lien ajouté à la liste blanche : ${linkToAdd}`);
                    } else {
                        await message.reply('⚠️ Ce lien est déjà dans la liste blanche');
                    }
                    return;
                    
                case 'remove-whitelist':
                    // Vérifier les permissions
                    if (!message.member.permissions.has(PermissionFlagsBits.ModerateMembers)) {
                        await message.reply('❌ Vous n\'avez pas la permission d\'utiliser cette commande.');
                        return;
                    }
                    
                    const linkToRemove = args[0];
                    if (!linkToRemove) {
                        await message.reply('❌ Veuillez fournir un lien.');
                        return;
                    }
                    
                    const index = config.whitelistedLinks.indexOf(linkToRemove);
                    if (index > -1) {
                        config.whitelistedLinks.splice(index, 1);
                        saveConfig();
                        await message.reply(`✅ Lien retiré de la liste blanche : ${linkToRemove}`);
                    } else {
                        await message.reply('⚠️ Ce lien n\'est pas dans la liste blanche');
                    }
                    return;
                    
                case 'list-whitelist':
                    // Vérifier les permissions
                    if (!message.member.permissions.has(PermissionFlagsBits.ModerateMembers)) {
                        await message.reply('❌ Vous n\'avez pas la permission d\'utiliser cette commande.');
                        return;
                    }
                    
                    if (config.whitelistedLinks.length === 0) {
                        await message.reply('📋 La liste blanche est vide');
                    } else {
                        const whitelistList = config.whitelistedLinks.map((link, i) => 
                            `${i + 1}. ${link}`
                        ).join('\n');
                        await message.reply(`📋 Liste blanche des liens autorisés :\n${whitelistList}`);
                    }
                    return;
                    
                case 'toggle-bot':
                    // Vérifier les permissions
                    if (!message.member.permissions.has(PermissionFlagsBits.Administrator)) {
                        await message.reply('❌ Vous n\'avez pas la permission d\'utiliser cette commande.');
                        return;
                    }
                    
                    config.enabled = !config.enabled;
                    saveConfig();
                    await message.reply(config.enabled ? '✅ Bot activé' : '❌ Bot désactivé');
                    return;
                    
                case 'clear_all':
                    // Vérifier les permissions
                    if (!message.member.permissions.has(PermissionFlagsBits.Administrator)) {
                        await message.reply('❌ Vous n\'avez pas la permission d\'utiliser cette commande.');
                        return;
                    }
                    
                    await message.reply('🔄 Suppression des liens Discord non autorisés en cours... Cette opération peut prendre du temps.');
                    
                    let totalDeleted = 0;
                    let totalServers = 0;
                    let totalChannels = 0;
                    let skippedChannels = 0;
                    
                    // Regex pour détecter les liens Discord
                    const discordLinkRegex = /(https?:\/\/)?(www\.)?(discord\.(gg|io|me|li)|discordapp\.com\/invite)\/[a-zA-Z0-9]+/gi;
                    
                    // Parcourir tous les serveurs
                    for (const guild of client.guilds.cache.values()) {
                        totalServers++;
                        
                        try {
                            // Récupérer tous les salons textuels
                            const channels = guild.channels.cache.filter(channel => 
                                channel.type === ChannelType.GuildText
                            );
                            
                            for (const channel of channels.values()) {
                                try {
                                    // Vérifier les permissions du bot dans le salon
                                    const permissions = channel.permissionsFor(client.user);
                                    if (!permissions.has(PermissionFlagsBits.ReadMessageHistory) || 
                                        !permissions.has(PermissionFlagsBits.ManageMessages)) {
                                        skippedChannels++;
                                        console.log(`Salon ${guild.name} #${channel.name} ignoré (permissions insuffisantes)`);
                                        continue;
                                    }
                                    
                                    totalChannels++;
                                    
                                    // Récupérer les messages récents (100 derniers)
                                    const messages = await channel.messages.fetch({ limit: 100 });
                                    
                                    for (const msg of messages.values()) {
                                        if (msg.author.bot) continue;
                                        
                                        const content = msg.content;
                                        const links = content.match(discordLinkRegex);
                                        
                                        if (links) {
                                            // Vérifier si les liens sont dans la liste blanche
                                            const nonWhitelistedLinks = links.filter(link => {
                                                const normalizedLink = link.toLowerCase();
                                                return !config.whitelistedLinks.some(whitelisted => 
                                                    normalizedLink.includes(whitelisted.toLowerCase()) ||
                                                    whitelisted.toLowerCase().includes(normalizedLink)
                                                );
                                            });
                                            
                                            if (nonWhitelistedLinks.length > 0) {
                                                try {
                                                    await msg.delete();
                                                    totalDeleted++;
                                                    console.log(`Message supprimé dans ${guild.name} #${channel.name} par ${msg.author.tag}`);
                                                } catch (deleteError) {
                                                    if (deleteError.code !== 10008) {
                                                        console.error('Erreur lors de la suppression:', deleteError);
                                                    }
                                                }
                                            }
                                        }
                                    }
                                } catch (channelError) {
                                    console.error(`Erreur dans le salon ${channel.name}:`, channelError);
                                    skippedChannels++;
                                }
                            }
                        } catch (guildError) {
                            console.error(`Erreur dans le serveur ${guild.name}:`, guildError);
                        }
                    }
                    
                    await message.channel.send(`✅ Suppression terminée !\n📊 Statistiques :\n- Serveurs parcourus : ${totalServers}\n- Salons parcourus : ${totalChannels}\n- Salons ignorés (permissions) : ${skippedChannels}\n- Messages supprimés : ${totalDeleted}`);
                    return;
                    
                case 'remove_all':
                    // Vérifier les permissions
                    if (!message.member.permissions.has(PermissionFlagsBits.Administrator)) {
                        await message.reply('❌ Vous n\'avez pas la permission d\'utiliser cette commande.');
                        return;
                    }
                    
                    const removedCount = config.whitelistedLinks.length;
                    config.whitelistedLinks = [];
                    saveConfig();
                    await message.reply(`✅ ${removedCount} lien(s) supprimé(s) de la liste blanche. La liste est maintenant vide.`);
                    return;
                    
                case 'reponse':
                    // Vérifier si le message est dans le salon logs
                    if (message.channelId !== config.logChannelId) {
                        await message.reply('❌ Cette commande ne peut être utilisée que dans le salon logs.');
                        return;
                    }
                    
                    const responseMessage = args.join(' ');
                    
                    if (!responseMessage) {
                        await message.reply('❌ Veuillez fournir un message à envoyer. Usage: `+reponse <message>`');
                        return;
                    }
                    
                    // Trouver l'utilisateur sanctionné le plus récent
                    const messages = await message.channel.messages.fetch({ limit: 20 });
                    let targetUserId = null;
                    
                    for (const [msgId, msg] of messages) {
                        if (recentMutes.has(msgId)) {
                            targetUserId = recentMutes.get(msgId);
                            break;
                        }
                    }
                    
                    if (!targetUserId) {
                        await message.reply('❌ Aucun utilisateur sanctionné récent trouvé pour répondre. Veuillez attendre qu\'un utilisateur soit sanctionné.');
                        return;
                    }
                    
                    try {
                        // Envoyer le message à l'utilisateur sanctionné
                        const user = await client.users.fetch(targetUserId);
                        
                        const responseEmbed = new EmbedBuilder()
                            .setColor(0x00FF00)
                            .setTitle('📬 Réponse de la modération')
                            .setDescription(responseMessage)
                            .setTimestamp();
                        
                        await user.send({ embeds: [responseEmbed] });
                        
                        // Confirmer l'envoi dans le salon logs
                        await message.reply(`✅ Message envoyé à ${user.tag}`);
                        
                        // Logger l'envoi
                        console.log(`Réponse envoyée à ${user.tag} par ${message.author.tag}`);
                        
                    } catch (error) {
                        console.error('Erreur lors de l\'envoi de la réponse:', error);
                        await message.reply('❌ Impossible d\'envoyer le message à l\'utilisateur (DM fermé ou utilisateur introuvable).');
                    }
                    return;
                    
                default:
                    await message.reply('❌ Commande inconnue. Utilisez +help pour voir les commandes disponibles.');
            }
        } catch (error) {
            console.error('Erreur lors de la commande:', error);
            await message.reply('❌ Une erreur est survenue lors de l\'exécution de la commande');
        }
        return; // Important: retourner après avoir traité la commande
    }
    
    // Détection des liens Discord (si ce n'est pas une commande)
    // Vérifier si le bot est activé
    if (!config.enabled) return;
    
    // Vérifier si le message contient un lien Discord
    const discordLinks = message.content.match(discordLinkRegex);
    
    if (discordLinks) {
        // Vérifier si au moins un lien n'est pas dans la liste blanche
        const nonWhitelistedLinks = discordLinks.filter(link => !isWhitelisted(link));
        
        if (nonWhitelistedLinks.length > 0) {
            try {
                // Récupérer le membre
                const member = await message.guild.members.fetch(message.author.id);
                
                // Vérifier si le membre est le staff member ou a des permissions de modérateur
                if (message.author.id === config.staffMemberId || 
                    member.permissions.has(PermissionFlagsBits.ModerateMembers) ||
                    member.permissions.has(PermissionFlagsBits.Administrator)) {
                    console.log(`Lien Discord détecté de ${message.author.tag} mais ignoré (membre staff/admin)`);
                    return;
                }
                
                // Supprimer le message
                try {
                    await message.delete();
                } catch (deleteError) {
                    if (deleteError.code === 10008) {
                        console.log('Message déjà supprimé, continuation du traitement...');
                    } else {
                        console.error('Erreur lors de la suppression du message:', deleteError);
                    }
                }
                
                // Vérifier si le bot a la permission de mute
                const botMember = await message.guild.members.fetch(client.user.id);
                if (!botMember.permissions.has(PermissionFlagsBits.ModerateMembers)) {
                    console.error('Le bot n\'a pas la permission de mute les membres');
                    await sendLog(message.guild, new EmbedBuilder()
                        .setColor(0xFF0000)
                        .setTitle('⚠️ Erreur de permissions')
                        .setDescription('Le bot n\'a pas la permission de mute les membres. Veuillez vérifier les permissions du bot.')
                        .setTimestamp());
                    return;
                }
                
                // Appliquer le mute
                const muteDurationMs = config.muteDuration * 60 * 1000;
                await member.timeout(muteDurationMs, config.muteReason);
                
                // Déterminer le message de salutation
                const hour = new Date().getHours();
                const greeting = hour < 18 ? 'Bonjour' : 'Bonsoir';
                
                // Envoyer le message privé
                const dmEmbed = new EmbedBuilder()
                    .setColor(0xFF0000)
                    .setTitle('🔇 Sanction appliquée')
                    .setDescription(`${greeting} ${message.author},\n\nNous avons constaté que tu as envoyé un lien Discord sur le serveur.\n\n**Lien détecté :**\n${nonWhitelistedLinks.join('\n')}\n\nPeux-tu nous expliquer la raison de cet envoi ?\n\nLa publicité et le partage de serveurs Discord ne sont pas autorisés sur ce serveur.\n\nPar conséquent, tu as été sanctionné :\n\n🔇 **Sanction :** Mute Discord\n⏱️ **Durée :** ${formatDuration(config.muteDuration)}\n📋 **Raison :** ${config.muteReason}\n\nSi tu souhaites contester cette sanction ou fournir des explications, tu peux répondre directement à ce message.\n\nLe membre du staff <@${config.staffMemberId}> examinera ta réponse ainsi que le message que tu as envoyé.\n\n**ID Discord de <@${config.staffMemberId}> :**\n${config.staffMemberId}\n\nCordialement,\nL'équipe de modération\n${message.guild.name}`)
                    .setTimestamp();
                
                await message.author.send({ embeds: [dmEmbed] }).catch(err => {
                    console.error('Impossible d\'envoyer le DM:', err);
                });
                
                // Envoyer les logs
                const logEmbed = new EmbedBuilder()
                    .setColor(0xFF0000)
                    .setTitle('🚫 Lien Discord détecté et supprimé')
                    .addFields(
                        { name: 'Utilisateur', value: `${message.author.tag} (${message.author.id})`, inline: true },
                        { name: 'Salon', value: `${message.channel.name}`, inline: true },
                        { name: 'Lien(s) détecté(s)', value: nonWhitelistedLinks.join('\n'), inline: false },
                        { name: 'Durée du mute', value: formatDuration(config.muteDuration), inline: true },
                        { name: 'Raison', value: config.muteReason, inline: true }
                    )
                    .setTimestamp();
                
                await sendLog(message.guild, logEmbed, message.author.id);
                
                console.log(`Lien Discord détecté de ${message.author.tag} - Mute appliqué pour ${formatDuration(config.muteDuration)}`);
                
            } catch (error) {
                console.error('Erreur lors du traitement du message:', error);
                
                // Envoyer un log d'erreur
                if (error.code === 50013) {
                    await sendLog(message.guild, new EmbedBuilder()
                        .setColor(0xFF0000)
                        .setTitle('⚠️ Erreur de permissions')
                        .setDescription(`Impossible de mute ${message.author.tag} (${message.author.id}). Le bot n'a pas les permissions nécessaires ou l'utilisateur a un rôle supérieur.`)
                        .addFields(
                            { name: 'Lien détecté', value: nonWhitelistedLinks.join('\n'), inline: false }
                        )
                        .setTimestamp());
                }
            }
        }
    }
});

// Gestion des erreurs
client.on('error', console.error);

// Connexion du bot
client.login(config.token);
