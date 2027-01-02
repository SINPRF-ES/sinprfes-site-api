"use strict";

const express = require("express");
const multer = require("multer");

const {
  MAX_FILE_BYTES
} = require("./document.upload");

const {
  createSimulationHandler
} = require("./institutional.controller");

function createConciliacaoRouter({
  db,
  authenticate,
  authorize,
  processor
}) {
  const router = express.Router();

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_FILE_BYTES,
      files: 3,
      fields: 0,
      parts: 4
    }
  }).array("documents", 3);

  router.post(
    "/bases/inspecionar",
    authenticate,
    authorize,
    (req, res, next) => {
      res.set("Cache-Control", "no-store");
      upload(req, res, error => error
        ? res.status(error.code === "LIMIT_FILE_SIZE" ? 413 : 400)
          .json({ success: false, code: "DOCUMENT_UPLOAD_INVALID" })
        : next());
    },
    require("./official.bases").inspectHandler
  );

  const officialRows = require("./official.rows");
  router.post(
    "/bases/:modelo/consultar",
    authenticate,
    authorize,
    officialRows.authorizeRows,
    (req, res, next) => {
      res.set("Cache-Control", "no-store");
      upload(req,res,error=>error
        ? res.status(error.code==="LIMIT_FILE_SIZE"?413:400)
          .json({success:false,code:"DOCUMENT_UPLOAD_INVALID"})
        : next());
    },
    officialRows.rowsHandler
  );

  const officialExport=require("./official.export");
  const exportUpload=multer({
    storage:multer.memoryStorage(),
    limits:{fileSize:MAX_FILE_BYTES,files:1,fields:1,fieldSize:128*1024,parts:3}
  }).array("documents",1);
  router.post(
    "/bases/:modelo/exportar/:formato",
    authenticate,
    authorize,
    officialExport.authorizeExport,
    (req,res,next)=>{
      res.set("Cache-Control","no-store");
      exportUpload(req,res,error=>error
        ? res.status(error.code==="LIMIT_FILE_SIZE"||error.code==="LIMIT_FIELD_VALUE"?413:400)
          .json({success:false,code:"DOCUMENT_UPLOAD_INVALID"})
        : next());
    },
    officialExport.exportHandler
  );

  router.post(
    "/simular",
    authenticate,
    authorize,
    (req, res, next) => {
      res.set("Cache-Control", "no-store");

      upload(req, res, error => {
        if (error) {
          return res.status(
            error.code === "LIMIT_FILE_SIZE"
              ? 413
              : 400
          ).json({
            success: false,
            code: "DOCUMENT_UPLOAD_INVALID",
            message:
              "Envie de um a tres documentos PDF ou D8 nativos."
          });
        }

        return next();
      });
    },
    createSimulationHandler(db, processor)
  );

  require("./operational006.router").mount(router, { db, authenticate, authorize, upload, processor: processor || require("./document.upload").processUploads });
  return router;
}

module.exports = {
  createConciliacaoRouter
};