document.documentElement.classList.replace('no-js', 'js');
try { if (sessionStorage.getItem('rubiy-intro')) document.documentElement.classList.add('seen'); } catch (e) { /* private mode */ }
