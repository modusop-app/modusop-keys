/**
 * ModusOp Keys — main entry point.
 * Per-project credentials sidebar for Nova.
 */

const Store = require("./store");
const Keychain = require("./keychain");
const { CredentialsDataProvider } = require("./sidebar");

let store;
let keychain;
let credentialsProvider;
let credentialsTreeView;

exports.activate = function () {
  store = new Store();
  keychain = new Keychain(store);

  if (!store.exists()) {
    // Will initialise on first use
  } else {
    store.load();
  }

  credentialsProvider = new CredentialsDataProvider(store, keychain);
  credentialsTreeView = new TreeView("modusop.keys.credentials", {
    dataProvider: credentialsProvider
  });

  store.onDidChange(() => {
    credentialsTreeView.reload();
  });

  registerCommands();
};

exports.deactivate = function () {
  if (credentialsProvider) {
    credentialsProvider.clearAllRevealed();
  }
  if (credentialsTreeView) {
    credentialsTreeView.dispose();
  }
};

function ensureInitialised() {
  if (!nova.workspace.path) {
    nova.workspace.showWarningMessage("Open a project first to use ModusOp Keys.");
    return false;
  }
  if (!store.data) {
    store.initialise();
  }
  return true;
}

function getSelectedEntries() {
  const selection = credentialsTreeView.selection;
  if (!selection || selection.length === 0) return [];
  return selection.filter(s => s.type === "entry");
}

function getSelectedEntry() {
  const entries = getSelectedEntries();
  return entries.length > 0 ? entries[0] : null;
}

function getSelectedCategories() {
  const selection = credentialsTreeView.selection;
  if (!selection || selection.length === 0) return [];
  return selection.filter(s => s.type === "category");
}

function getSelectedCategory() {
  const cats = getSelectedCategories();
  if (cats.length > 0) return cats[0];
  const entry = getSelectedEntry();
  if (entry) return { id: entry.categoryId };
  return null;
}

function copyToClipboard(text) {
  nova.clipboard.writeText(text).then(() => {
    const clearSeconds = nova.config.get("modusop.keys.clipboardClearSeconds");
    const timeout = (clearSeconds !== null && clearSeconds !== undefined) ? clearSeconds : 30;
    if (timeout > 0) {
      setTimeout(() => nova.clipboard.writeText(""), timeout * 1000);
    }
  });
}

function reg(name, handler) {
  nova.subscriptions.add(nova.commands.register(name, handler));
}

function registerCommands() {
  reg("modusop.keys.init", () => {
    if (!nova.workspace.path) {
      nova.workspace.showWarningMessage("Open a project first.");
      return;
    }
    if (store.exists()) {
      nova.workspace.showInformativeMessage("ModusOp Keys is already initialised for this project.");
      return;
    }
    store.initialise();
    nova.workspace.showInformativeMessage(`ModusOp Keys initialised for ${store.projectName}.`);
  });

  reg("modusop.keys.refresh", () => {
    store.load();
    credentialsProvider.clearAllRevealed();
    credentialsTreeView.reload();
  });

  reg("modusop.keys.add", () => {
    if (!ensureInitialised()) return;

    const categories = store.categories;
    if (categories.length === 0) {
      nova.workspace.showChoicePalette(
        ["Add Category", "Restore Defaults"],
        { placeholder: "No categories yet" },
        (choice) => {
          if (choice === "Add Category") {
            nova.commands.invoke("modusop.keys.addCategory");
          } else if (choice === "Restore Defaults") {
            store.initialise();
          }
        }
      );
      return;
    }

    const categoryLabels = ["+ New Category"].concat(categories.map(c => c.label));
    nova.workspace.showChoicePalette(
      categoryLabels,
      { placeholder: "Select category" },
      (choice) => {
        if (!choice) return;
        if (choice === "+ New Category") {
          nova.commands.invoke("modusop.keys.addCategory");
          return;
        }
        const category = categories.find(c => c.label === choice);
        if (!category) return;
        promptAddEntry(category.id);
      }
    );
  });

  reg("modusop.keys.addCategory", () => {
    if (!ensureInitialised()) return;

    nova.workspace.showInputPanel("Category name:", {
      label: "Name",
      placeholder: "e.g. Stripe, AWS, Social Media",
      prompt: "Add"
    }, (name) => {
      if (!name) return;
      const id = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      if (store.getCategory(id)) {
        nova.workspace.showWarningMessage(`Category "${name}" already exists.`);
        return;
      }
      store.addCategory(id, name, "category-custom");
    });
  });

  reg("modusop.keys.copyPassword", () => {
    const entries = getSelectedEntries();
    if (entries.length === 0) return;

    if (entries.length === 1) {
      const password = keychain.getPassword(entries[0].categoryId, entries[0].label);
      if (password) {
        copyToClipboard(password);
        nova.workspace.showInformativeMessage("Password copied to clipboard.");
      } else {
        nova.workspace.showWarningMessage("No password stored for this entry.");
      }
    } else {
      const passwords = entries
        .map(e => keychain.getPassword(e.categoryId, e.label))
        .filter(Boolean);
      if (passwords.length > 0) {
        copyToClipboard(passwords.join("\n"));
        nova.workspace.showInformativeMessage(`${passwords.length} passwords copied to clipboard.`);
      } else {
        nova.workspace.showWarningMessage("No passwords stored for selected entries.");
      }
    }
  });

  reg("modusop.keys.copyUsername", () => {
    const entry = getSelectedEntry();
    if (!entry) return;

    if (entry.username) {
      copyToClipboard(entry.username);
      nova.workspace.showInformativeMessage("Username copied to clipboard.");
    } else {
      nova.workspace.showWarningMessage("No username set for this entry.");
    }
  });

  reg("modusop.keys.openURL", () => {
    const entry = getSelectedEntry();
    if (!entry || !entry.url) {
      nova.workspace.showWarningMessage("No URL set for this entry.");
      return;
    }
    nova.openURL(entry.url);
  });

  reg("modusop.keys.revealPassword", () => {
    const entry = getSelectedEntry();
    if (!entry) return;
    credentialsProvider.revealPassword(entry.categoryId, entry.label, credentialsTreeView);
  });

  reg("modusop.keys.editEntry", () => {
    const entry = getSelectedEntry();
    if (!entry) return;
    promptEditEntry(entry.categoryId, entry.label);
  });

  reg("modusop.keys.deleteEntry", () => {
    const entries = getSelectedEntries();
    if (entries.length === 0) return;

    const msg = entries.length === 1
      ? `Delete "${entries[0].label}"? This will remove the credential from Keychain.`
      : `Delete ${entries.length} entries? This will remove all credentials from Keychain.`;

    nova.workspace.showActionPanel(msg, { buttons: ["Delete", "Cancel"] }, (index) => {
      if (index !== 0) return;
      for (const entry of entries) {
        keychain.removePassword(entry.categoryId, entry.label);
        store.removeEntry(entry.categoryId, entry.label);
      }
    });
  });

  reg("modusop.keys.editCategory", () => {
    const cat = getSelectedCategory();
    if (!cat) return;
    const category = store.getCategory(cat.id);
    if (!category) return;

    nova.workspace.showInputPanel("Category name:", {
      label: "Name",
      value: category.label,
      prompt: "Save"
    }, (name) => {
      if (!name) return;
      store.updateCategory(cat.id, name);
    });
  });

  reg("modusop.keys.deleteCategory", () => {
    const cats = getSelectedCategories();
    if (cats.length === 0) return;

    const categories = cats.map(c => store.getCategory(c.id)).filter(Boolean);
    if (categories.length === 0) return;

    const totalEntries = categories.reduce((sum, c) => sum + (c.entries ? c.entries.length : 0), 0);
    const msg = categories.length === 1
      ? (totalEntries > 0
        ? `Delete "${categories[0].label}" and its ${totalEntries} entries?`
        : `Delete "${categories[0].label}"?`)
      : `Delete ${categories.length} categories and ${totalEntries} entries?`;

    nova.workspace.showActionPanel(msg, { buttons: ["Delete", "Cancel"] }, (index) => {
      if (index !== 0) return;
      for (const category of categories) {
        if (category.entries) {
          for (const entry of category.entries) {
            keychain.removePassword(category.id, entry.label);
          }
        }
        store.removeCategory(category.id);
      }
    });
  });
}

// Prompt flows

function promptAddEntry(categoryId) {
  nova.workspace.showInputPanel("Entry label:", {
    label: "Label",
    placeholder: "e.g. admin, info@client.com",
    prompt: "Next"
  }, (label) => {
    if (!label) return;

    if (store.getEntry(categoryId, label)) {
      nova.workspace.showWarningMessage(`Entry "${label}" already exists in this category.`);
      return;
    }

    nova.workspace.showInputPanel("Username (optional):", {
      label: "Username",
      placeholder: "e.g. admin@example.com",
      prompt: "Next"
    }, (username) => {
      if (username === null) return;

      nova.workspace.showInputPanel("URL (optional):", {
        label: "URL",
        placeholder: "e.g. https://example.com/wp-admin",
        prompt: "Next"
      }, (url) => {
        if (url === null) return;

        nova.workspace.showInputPanel("Notes (optional):", {
          label: "Notes",
          placeholder: "Any relevant notes",
          prompt: "Next"
        }, (entryNotes) => {
          if (entryNotes === null) return;

          nova.workspace.showInputPanel("Password / Secret:", {
            label: "Secret",
            placeholder: "Enter password or API key",
            secure: true,
            prompt: "Save"
          }, (secret) => {
            if (secret === null) return;

            store.addEntry(categoryId, {
              label: label,
              username: username || undefined,
              url: url || undefined,
              notes: entryNotes || undefined
            });

            if (secret) {
              keychain.setPassword(categoryId, label, secret);
            }

            nova.workspace.showInformativeMessage(`Entry "${label}" added.`);
          });
        });
      });
    });
  });
}

function promptEditEntry(categoryId, entryLabel) {
  const entry = store.getEntry(categoryId, entryLabel);
  if (!entry) return;

  const choices = ["Edit Username", "Edit URL", "Edit Notes", "Change Password"];
  nova.workspace.showChoicePalette(choices, { placeholder: "What to edit?" }, (choice) => {
    if (!choice) return;

    if (choice === "Edit Username") {
      nova.workspace.showInputPanel("Username:", {
        label: "Username",
        value: entry.username || "",
        prompt: "Save"
      }, (value) => {
        if (value === null) return;
        store.updateEntry(categoryId, entryLabel, { username: value || undefined });
      });
    }

    if (choice === "Edit URL") {
      nova.workspace.showInputPanel("URL:", {
        label: "URL",
        value: entry.url || "",
        prompt: "Save"
      }, (value) => {
        if (value === null) return;
        store.updateEntry(categoryId, entryLabel, { url: value || undefined });
      });
    }

    if (choice === "Edit Notes") {
      nova.workspace.showInputPanel("Notes:", {
        label: "Notes",
        value: entry.notes || "",
        prompt: "Save"
      }, (value) => {
        if (value === null) return;
        store.updateEntry(categoryId, entryLabel, { notes: value || undefined });
      });
    }

    if (choice === "Change Password") {
      nova.workspace.showInputPanel("New password:", {
        label: "Secret",
        secure: true,
        prompt: "Save"
      }, (value) => {
        if (value === null || !value) return;
        keychain.setPassword(categoryId, entryLabel, value);
        nova.workspace.showInformativeMessage("Password updated.");
      });
    }
  });
}
