import { preview } from './gallery.js';
import { defineCustom } from './custom.js';

const STORAGE_KEY = 'destruction-simulator-creations';

/**
 * Save the current world to browser storage.
 */
export function saveCreation(world, title, storage = localStorage, custom = null) {
    const creations = getSavedCreations(storage);

    const creation = {
    id: crypto.randomUUID(),
    title: title.trim(),
    createdAt: new Date().toISOString(),
    custom: custom ? { ...custom } : null,
    simulation_data: {
        version: 1,
        width: world.width,
        height: world.height,
        cells: world.grid.cells.map((pixel) => pixel?.type ?? null),
    },
};

    creations.push(creation);
    storage.setItem(STORAGE_KEY, JSON.stringify(creations));

    return creation;
}

/**
 * Retrieve all locally saved creations.
 */
export function getSavedCreations(storage = localStorage) {
    try {
        const saved = storage.getItem(STORAGE_KEY);
        if (!saved) return [];

        const creations = JSON.parse(saved);
        return Array.isArray(creations) ? creations : [];
    } catch {
        return [];
    }
}

/**
 * Delete a locally saved creation by ID.
 */
export function deleteSavedCreation(id, storage = localStorage) {
    const creations = getSavedCreations(storage);
    const updated = creations.filter((creation) => creation.id !== id);

    storage.setItem(STORAGE_KEY, JSON.stringify(updated));

    return updated;
}

/**
 * Connects local creation storage to the simulator interface.
 */
export function setupLocalCreations(
    current,
    createPixel,
    beforeLoad = () => { },
    getCustom = () => null,
    setCustom = () => { }
) {
    const dialog = document.getElementById('my-creations-dialog');
    const list = document.getElementById('my-creations-list');

    function loadCreation(creation) {
        const { width, height, cells } = creation.simulation_data;

        beforeLoad(width, height);

        if (creation.custom) {
            setCustom(creation.custom);
        }

        const world = current();
        world.grid.cells.fill(null);

        cells.forEach((type, i) => {
            if (type) {
                world.set(i % width, Math.floor(i / width), createPixel(type));
            }
        });

        dialog.close();
    }

    function renderCreations() {
        const creations = getSavedCreations();

        list.replaceChildren();

        if (!creations.length) {
            list.textContent = 'You have no saved creations yet.';
            return;
        }

        for (const creation of creations) {
            const card = document.createElement('li');
            const currentCustom = getCustom();

            if (creation.custom) {
                defineCustom(creation.custom);
            }

            const thumb = preview(creation.simulation_data, createPixel);

            if (currentCustom) {
                defineCustom(currentCustom);
            }

            const title = document.createElement('strong');
            title.textContent = creation.title;

            const date = document.createElement('p');
            date.className = 'note';
            date.textContent = new Date(creation.createdAt).toLocaleDateString();

            const actions = document.createElement('div');
            actions.className = 'actions';

            const loadButton = document.createElement('button');
            loadButton.textContent = 'Load';
            loadButton.onclick = () => loadCreation(creation);

            const deleteButton = document.createElement('button');
            deleteButton.textContent = 'Delete';
            deleteButton.onclick = () => {
                if (!confirm(`Delete "${creation.title}"?`)) return;

                deleteSavedCreation(creation.id);
                renderCreations();
            };

            actions.append(loadButton, deleteButton);
            card.append(thumb, title, date, actions);
            list.append(card);
        }
    }

    document.getElementById('save-creation').onclick = () => {
        const title = prompt('Give your creation a name:');

        if (!title?.trim()) return;

        try {
            saveCreation(current(), title, localStorage, getCustom());
            alert(`"${title.trim()}" saved successfully!`);
        } catch {
            alert('Unable to save your creation. Browser storage may be full.');
        }
    };

    document.getElementById('my-creations').onclick = () => {
        renderCreations();
        dialog.showModal();
    };
}