#!/usr/bin/env node
// MineGeo - buat pasangan kunci Ed25519 untuk menandatangani manifest pembaruan (opsional).
// Kunci publik ditulis ke updater/update-pubkey.pem (ikut aplikasi; mulai versi itu manifest WAJIB bertanda tangan).
// Kunci privat dicetak SEKALI ke layar: simpan sebagai secret GitHub Actions bernama UPDATE_SIGNING_KEY,
// jangan di-commit. Jalankan di komputer Anda sendiri: node scripts/update-keygen.cjs
'use strict';
const crypto = require('crypto'), fs = require('fs'), path = require('path');
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const pub = publicKey.export({ type: 'spki', format: 'pem' });
fs.writeFileSync(path.join(__dirname, '..', 'updater', 'update-pubkey.pem'), pub);
console.log('Kunci publik → updater/update-pubkey.pem\n\nKunci privat (secret UPDATE_SIGNING_KEY):\n');
console.log(privateKey.export({ type: 'pkcs8', format: 'pem' }));
