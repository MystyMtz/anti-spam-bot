// Sélectionner tout
document.getElementById('selectAll').addEventListener('click', function() {
    const checkboxes = document.querySelectorAll('.server-checkbox');
    const allChecked = Array.from(checkboxes).every(cb => cb.checked);
    
    checkboxes.forEach(checkbox => {
        checkbox.checked = !allChecked;
    });
});

// Inviter la sélection
document.getElementById('inviteSelected').addEventListener('click', function() {
    const checkboxes = document.querySelectorAll('.server-checkbox:checked');
    const selectedGuilds = Array.from(checkboxes).map(cb => cb.dataset.guildId);
    
    if (selectedGuilds.length === 0) {
        alert('Veuillez sélectionner au moins un serveur');
        return;
    }
    
    const clientId = document.querySelector('a[href*="discord.com/oauth2"]').href.match(/client_id=(\d+)/)[1];
    
    let openedWindows = 0;
    let delay = 0;
    
    selectedGuilds.forEach((guildId, index) => {
        setTimeout(() => {
            const inviteUrl = `https://discord.com/oauth2/authorize?client_id=${clientId}&permissions=8&scope=bot%20applications.commands&guild_id=${guildId}`;
            const newWindow = window.open(inviteUrl, '_blank');
            if (newWindow) {
                openedWindows++;
            }
            
            // Message après la dernière fenêtre
            if (index === selectedGuilds.length - 1) {
                setTimeout(() => {
                    if (openedWindows > 0) {
                        alert(`${openedWindows} fenêtre(s) d'invitation ouverte(s). Veuillez accepter l'invitation dans chaque fenêtre.`);
                    } else {
                        alert('Les fenêtres ont été bloquées par votre navigateur. Veuillez autoriser les pop-ups pour ce site.');
                    }
                }, 500);
            }
        }, delay);
        
        delay += 1000; // 1 seconde de délai entre chaque fenêtre
    });
});

// Animation des cartes
const serverCards = document.querySelectorAll('.server-card');
serverCards.forEach(card => {
    card.addEventListener('mouseenter', function() {
        this.style.transform = 'translateY(-5px)';
    });
    
    card.addEventListener('mouseleave', function() {
        this.style.transform = 'translateY(0)';
    });
});
