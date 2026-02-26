const { app, BrowserWindow, desktopCapturer, ipcMain, screen } = require('electron');
const path = require('path');
const robot = require('robotjs');

// Configuración opcional
robot.setMouseDelay(2);

let mainWindow;

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1000,
        height: 700,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false
        }
    });

    mainWindow.loadFile('index.html');
}

app.whenReady().then(() => {
    createWindow();

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createWindow();
        }
    });
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

// IPC Handler para obtener las fuentes de video
ipcMain.handle('get-desktop-sources', async () => {
    const sources = await desktopCapturer.getSources({ types: ['screen'] });
    if (sources.length > 0) {
        return sources[0].id; // La pantalla principal
    }
    return null;
});

// IPC Handler para eventos de ratón
ipcMain.on('mouse-event', (event, data) => {
    try {
        const { action, x, y, button } = data;

        // Obtenemos el tamaño real de la pantalla
        const screenSize = robot.getScreenSize();
        const targetX = Math.round(x * screenSize.width);
        const targetY = Math.round(y * screenSize.height);

        if (action === 'move') {
            robot.moveMouse(targetX, targetY);
        } else if (action === 'click') {
            robot.moveMouse(targetX, targetY);
            robot.mouseClick(button === 2 ? 'right' : 'left', false);
        } else if (action === 'down') {
            robot.moveMouse(targetX, targetY);
            robot.mouseToggle('down', button === 2 ? 'right' : 'left');
        } else if (action === 'up') {
            robot.moveMouse(targetX, targetY);
            robot.mouseToggle('up', button === 2 ? 'right' : 'left');
        }
    } catch (err) {
        console.error('Error controlando el ratón:', err);
    }
});

// IPC Handler para eventos de teclado
ipcMain.on('keyboard-event', (event, data) => {
    try {
        const { action, keyId } = data;
        const keyMap = {
            'Enter': 'enter',
            'Backspace': 'backspace',
            'Escape': 'escape',
            ' ': 'space',
            'Tab': 'tab',
            'ArrowUp': 'up',
            'ArrowDown': 'down',
            'ArrowLeft': 'left',
            'ArrowRight': 'right'
        };

        let targetKey = keyMap[keyId] || keyId.toLowerCase();

        // Robotjs a veces lanza error si la tecla no es válida o soportada
        const specialKeys = ['enter', 'backspace', 'escape', 'space', 'tab', 'up', 'down', 'left', 'right', 'shift', 'control', 'alt', 'command'];
        if (targetKey.length > 1 && !specialKeys.includes(targetKey)) {
            return; // Ignorar si no está soportado para evitar crash
        }

        if (action === 'down') {
            robot.keyToggle(targetKey, 'down');
        } else if (action === 'up') {
            robot.keyToggle(targetKey, 'up');
        }
    } catch (err) {
        console.error('Error controlando teclado:', err);
    }
});
