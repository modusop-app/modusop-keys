/**
 * Store — manages .nova/keys.json read/write and provides the project identifier.
 */

const DEFAULT_CATEGORIES = [
  {
    id: "wordpress",
    label: "WordPress / CMS",
    icon: "category-web",
    entries: []
  },
  {
    id: "google-workspace",
    label: "Google Workspace / Email",
    icon: "category-email",
    entries: []
  },
  {
    id: "api-keys",
    label: "API Keys",
    icon: "category-api",
    entries: []
  },
  {
    id: "database",
    label: "Database",
    icon: "category-database",
    entries: []
  },
  {
    id: "hosting",
    label: "Hosting / Server",
    icon: "category-custom",
    entries: []
  }
];

class Store {
  constructor() {
    this._data = null;
    this._loadAttempted = false;
    this._listeners = [];
  }

  get projectId() {
    if (!nova.workspace.path) return null;
    return nova.workspace.path
      .split("/")
      .pop()
      .toLowerCase()
      .replace(/\s+/g, "-");
  }

  get projectName() {
    if (!nova.workspace.path) return "No Project";
    return nova.workspace.path.split("/").pop();
  }

  get keysPath() {
    if (!nova.workspace.path) return null;
    return nova.path.join(nova.workspace.path, ".nova", "keys.json");
  }

  load() {
    const path = this.keysPath;
    if (!path) return null;

    this._loadAttempted = true;
    try {
      const file = nova.fs.open(path, "r");
      const content = file.read();
      file.close();
      this._data = JSON.parse(content);
    } catch (e) {
      this._data = null;
    }

    return this._data;
  }

  save() {
    const path = this.keysPath;
    if (!path || !this._data) return false;

    try {
      // Ensure .nova directory exists
      const novaDir = nova.path.join(nova.workspace.path, ".nova");
      try {
        nova.fs.mkdir(novaDir);
      } catch (dirErr) {
        // Directory likely already exists
      }

      const file = nova.fs.open(path, "w");
      file.write(JSON.stringify(this._data, null, 2));
      file.close();
      this._notifyChange();
      return true;
    } catch (e) {
      console.error("ModusOp Keys: Failed to save keys.json:", e.message);
      return false;
    }
  }

  get data() {
    if (!this._data && !this._loadAttempted) {
      this._loadAttempted = true;
      this.load();
    }
    return this._data;
  }

  get categories() {
    return this.data ? this.data.categories || [] : [];
  }

  initialise() {
    this._data = {
      projectName: this.projectName,
      categories: JSON.parse(JSON.stringify(DEFAULT_CATEGORIES))
    };
    this.save();
    return this._data;
  }

  exists() {
    const path = this.keysPath;
    if (!path) return false;
    try {
      const stat = nova.fs.stat(path);
      return stat !== null && stat !== undefined;
    } catch (e) {
      return false;
    }
  }

  // Listener pattern (matching Nova conventions)

  onDidChange(callback) {
    this._listeners.push(callback);
    return {
      dispose: () => {
        const idx = this._listeners.indexOf(callback);
        if (idx >= 0) this._listeners.splice(idx, 1);
      }
    };
  }

  _notifyChange() {
    for (const listener of this._listeners) {
      try {
        listener();
      } catch (e) {
        console.error("ModusOp Keys: Store listener error:", e.message);
      }
    }
  }

  // Category operations

  addCategory(id, label, icon) {
    if (!this._data) return;
    this._data.categories.push({
      id: id,
      label: label,
      icon: icon || "category-custom",
      entries: []
    });
    this.save();
  }

  updateCategory(categoryId, label) {
    if (!this._data) return;
    const cat = this._data.categories.find(c => c.id === categoryId);
    if (cat) {
      cat.label = label;
      this.save();
    }
  }

  removeCategory(categoryId) {
    if (!this._data) return;
    this._data.categories = this._data.categories.filter(c => c.id !== categoryId);
    this.save();
  }

  getCategory(categoryId) {
    if (!this._data) return null;
    return this._data.categories.find(c => c.id === categoryId) || null;
  }

  // Entry operations

  addEntry(categoryId, entry) {
    const cat = this.getCategory(categoryId);
    if (!cat) return;
    cat.entries.push(entry);
    this.save();
  }

  updateEntry(categoryId, entryLabel, updates) {
    const cat = this.getCategory(categoryId);
    if (!cat) return;
    const entry = cat.entries.find(e => e.label === entryLabel);
    if (entry) {
      Object.assign(entry, updates);
      this.save();
    }
  }

  removeEntry(categoryId, entryLabel) {
    const cat = this.getCategory(categoryId);
    if (!cat) return;
    cat.entries = cat.entries.filter(e => e.label !== entryLabel);
    this.save();
  }

  getEntry(categoryId, entryLabel) {
    const cat = this.getCategory(categoryId);
    if (!cat) return null;
    return cat.entries.find(e => e.label === entryLabel) || null;
  }
}

module.exports = Store;
