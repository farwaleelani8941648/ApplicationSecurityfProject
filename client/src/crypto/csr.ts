import forge from "node-forge";
import "node-forge/lib/pki.js";
import "node-forge/lib/pkcs12.js";
import "node-forge/lib/rsa.js";

export interface GeneratedCsr {
  csrPem: string;
  privateKeyPem: string;
}

/**
 * Generates an RSA-2048 keypair and a PKCS#10 CSR for the given subject.
 */
export async function generateCsr(commonName: string): Promise<GeneratedCsr> {
  return new Promise((resolve, reject) => {
    forge.pki.rsa.generateKeyPair({ bits: 2048, workers: -1 }, (err, keypair) => {
      if (err) return reject(err);

      const csr = forge.pki.createCertificationRequest();
      csr.publicKey = keypair.publicKey;
      csr.setSubject([
        {
          name: "commonName",
          value: commonName,
        },
      ]);

      csr.sign(keypair.privateKey);

      const csrPem = forge.pki.certificationRequestToPem(csr);
      const privateKeyPem = forge.pki.privateKeyToPem(keypair.privateKey);

      resolve({ csrPem, privateKeyPem });
    });
  });
}

export function assertPrivateKeyMatchesCertificate(
  privateKeyPem: string,
  certificatePem: string
): void {
  const privateKey = forge.pki.privateKeyFromPem(privateKeyPem);
  const cert = forge.pki.certificateFromPem(certificatePem);
  const certPublicKey = cert.publicKey as forge.pki.rsa.PublicKey;

  if (
    !("n" in certPublicKey) ||
    !("e" in certPublicKey) ||
    !privateKey.n.equals(certPublicKey.n) ||
    !privateKey.e.equals(certPublicKey.e)
  ) {
    throw new Error(
      "Private key does not match this certificate. Download the latest approved certificate, or request a new one from this browser."
    );
  }
}

/**
 * Bundles a signed certificate and private key into a PKCS#12 (.p12) file.
 * This is kept as a fallback. The app uses the backend/OpenSSL path for downloads
 * because node-forge cannot encode the ECDSA step-ca chain into PKCS#12.
 */
export function createP12(
  privateKeyPem: string,
  certificatePem: string,
  _rootCaPem: string,
  password: string
): Uint8Array {
  assertPrivateKeyMatchesCertificate(privateKeyPem, certificatePem);

  const privateKey = forge.pki.privateKeyFromPem(privateKeyPem);
  const cert = forge.pki.certificateFromPem(certificatePem);
  const pkcs12 = forge.pkcs12 as {
    toPkcs12Asn1: (
      privateKey: unknown,
      certChain: unknown[],
      password: string,
      options: {
        algorithm: string;
        friendlyName: string;
        generateLocalKeyId: boolean;
      }
    ) => forge.asn1.Asn1;
  };

  const p12Asn1 = pkcs12.toPkcs12Asn1(
    privateKey,
    [cert],
    password,
    {
      algorithm: "3des",
      friendlyName: "FolderSecure doctor certificate",
      generateLocalKeyId: true,
    }
  );

  const p12Der = forge.asn1.toDer(p12Asn1).getBytes();
  const p12Uint8 = new Uint8Array(p12Der.length);
  for (let i = 0; i < p12Der.length; i++) {
    p12Uint8[i] = p12Der.charCodeAt(i);
  }

  return p12Uint8;
}
