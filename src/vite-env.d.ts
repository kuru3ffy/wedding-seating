/// <reference types="vite/client" />

/** Google Identity Services（https://accounts.google.com/gsi/client） */
interface GoogleCredentialResponse {
  credential: string;
}

interface Window {
  google?: {
    accounts: {
      id: {
        initialize: (config: {
          client_id: string;
          callback: (response: GoogleCredentialResponse) => void;
        }) => void;
        renderButton: (
          parent: HTMLElement,
          options: Record<string, string>,
        ) => void;
        disableAutoSelect: () => void;
      };
    };
  };
}
