/**
 * Keychain — wrapper around Nova Credentials API.
 * All secrets live in macOS Keychain, never on disk.
 * Note: Nova's credentials API is synchronous.
 */

class Keychain {
  constructor(store) {
    this._store = store;
  }

  _service(categoryId) {
    const projectId = this._store.projectId;
    if (!projectId) return null;
    return `modusop.keys/${projectId}/${categoryId}`;
  }

  getPassword(categoryId, entryLabel) {
    const service = this._service(categoryId);
    if (!service) return null;

    try {
      return nova.credentials.getPassword(service, entryLabel);
    } catch (e) {
      console.error("ModusOp Keys: Keychain read failed:", e.message);
      return null;
    }
  }

  setPassword(categoryId, entryLabel, secret) {
    const service = this._service(categoryId);
    if (!service) return false;

    try {
      nova.credentials.setPassword(service, entryLabel, secret);
      return true;
    } catch (e) {
      console.error("ModusOp Keys: Keychain write failed:", e.message);
      return false;
    }
  }

  removePassword(categoryId, entryLabel) {
    const service = this._service(categoryId);
    if (!service) return false;

    try {
      nova.credentials.removePassword(service, entryLabel);
      return true;
    } catch (e) {
      console.error("ModusOp Keys: Keychain delete failed:", e.message);
      return false;
    }
  }

  movePassword(oldCategoryId, newCategoryId, entryLabel) {
    const secret = this.getPassword(oldCategoryId, entryLabel);
    if (secret) {
      this.setPassword(newCategoryId, entryLabel, secret);
      this.removePassword(oldCategoryId, entryLabel);
    }
  }
}

module.exports = Keychain;
