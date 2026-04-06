/**
 * Sidebar — TreeView data provider for credentials section.
 */

class CategoryItem {
  constructor(category) {
    this.type = "category";
    this.id = category.id;
    this.label = category.label;
    this.icon = category.icon;
    this.entries = category.entries || [];
  }
}

class EntryItem {
  constructor(entry, categoryId) {
    this.type = "entry";
    this.categoryId = categoryId;
    this.label = entry.label;
    this.username = entry.username || "";
    this.url = entry.url || "";
    this.notes = entry.notes || "";
  }
}

class CredentialsDataProvider {
  constructor(store, keychain) {
    this._store = store;
    this._keychain = keychain;
    this._revealedEntries = new Map();
    this._revealTimers = new Map();
  }

  getChildren(element) {
    if (!this._store.data) return [];

    if (!element) {
      return this._store.categories.map(cat => new CategoryItem(cat));
    }

    if (element instanceof CategoryItem) {
      return element.entries.map(e => new EntryItem(e, element.id));
    }

    return [];
  }

  getTreeItem(element) {
    if (element instanceof CategoryItem) {
      const item = new TreeItem(element.label);
      item.identifier = `cat:${element.id}`;
      item.image = element.icon;
      item.collapsibleState = TreeItemCollapsibleState.Expanded;
      item.contextValue = "category";
      return item;
    }

    if (element instanceof EntryItem) {
      const item = new TreeItem(element.label);
      item.identifier = `entry:${element.categoryId}/${element.label}`;
      item.contextValue = "entry";
      item.command = "modusop.keys.copyPassword";
      item.collapsibleState = TreeItemCollapsibleState.None;

      // Build tooltip
      const tooltipParts = [];
      if (element.username) tooltipParts.push(`User: ${element.username}`);
      if (element.url) tooltipParts.push(`URL: ${element.url}`);
      if (element.notes) tooltipParts.push(element.notes);
      tooltipParts.push("Double-click to copy password");
      item.tooltip = tooltipParts.join("\n");

      const revealKey = `${element.categoryId}/${element.label}`;
      if (this._revealedEntries.has(revealKey)) {
        item.descriptiveText = this._revealedEntries.get(revealKey);
      } else if (element.username) {
        item.descriptiveText = element.username;
      } else if (element.notes) {
        item.descriptiveText = element.notes;
      }

      return item;
    }

    return null;
  }

  revealPassword(categoryId, entryLabel, treeView) {
    const revealKey = `${categoryId}/${entryLabel}`;

    if (this._revealedEntries.has(revealKey)) {
      this._hidePassword(revealKey);
      treeView.reload();
      return;
    }

    const password = this._keychain.getPassword(categoryId, entryLabel);
    if (!password) {
      nova.workspace.showWarningMessage("No password stored for this entry.");
      return;
    }

    this._revealedEntries.set(revealKey, password);
    treeView.reload();

    const revealSeconds = nova.config.get("modusop.keys.revealSeconds") || 3;
    const timer = setTimeout(() => {
      this._hidePassword(revealKey);
      treeView.reload();
    }, revealSeconds * 1000);

    if (this._revealTimers.has(revealKey)) {
      clearTimeout(this._revealTimers.get(revealKey));
    }
    this._revealTimers.set(revealKey, timer);
  }

  _hidePassword(revealKey) {
    this._revealedEntries.delete(revealKey);
    if (this._revealTimers.has(revealKey)) {
      clearTimeout(this._revealTimers.get(revealKey));
      this._revealTimers.delete(revealKey);
    }
  }

  clearAllRevealed() {
    this._revealedEntries.clear();
    for (const timer of this._revealTimers.values()) {
      clearTimeout(timer);
    }
    this._revealTimers.clear();
  }
}

module.exports = {
  CredentialsDataProvider,
  CategoryItem,
  EntryItem
};
