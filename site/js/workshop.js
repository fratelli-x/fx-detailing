(function () {
  var KEY = "fxEnquiriesPassword";
  var panel = null;
  var current = null;

  function password() {
    try { return sessionStorage.getItem(KEY) || ""; } catch (err) { return ""; }
  }

  function text(value) { return value == null ? "" : String(value); }

  function money(value) {
    var number = Number(value);
    if (!isFinite(number)) number = 0;
    return Math.round(number * 100) / 100;
  }

  function localValue(value) {
    var raw = text(value);
    var match = raw.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/);
    return match ? match[1] + "T" + match[2] : "";
  }

  function api(method, body) {
    var options = {
      method: method,
      headers: { "x-admin-password": password() }
    };
    if (method !== "GET" && body) {
      options.headers["Content-Type"] = "application/json";
      options.body = JSON.stringify(body);
    }
    var url = "/.netlify/functions/workshop";
    if (method === "GET") url += "?enquiry_id=" + encodeURIComponent(body);
    return fetch(url, options).then(function (response) {
      return response.json().catch(function () { return {}; }).then(function (data) {
        if (response.status === 401) throw new Error("auth");
        if (!response.ok) throw new Error(data.error || "Workshop request failed");
        return data;
      });
    });
  }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (key) {
      if (key === "text") node.textContent = attrs[key];
      else if (key === "className") node.className = attrs[key];
      else node.setAttribute(key, attrs[key]);
    });
    (children || []).forEach(function (child) { node.appendChild(child); });
    return node;
  }

  function field(label, input) {
    var wrap = el("label", { text: label });
    wrap.appendChild(input);
    return wrap;
  }

  function input(name, type, value) {
    var node = el(type === "textarea" ? "textarea" : "input");
    if (type && type !== "textarea") node.type = type;
    node.name = name;
    node.value = text(value);
    return node;
  }

  function ensurePanel() {
    if (panel) return panel;
    panel = el("div", { className: "workshop-panel", hidden: "hidden" });
    panel.innerHTML = '<div class="workshop-backdrop"></div><div class="workshop-card" role="dialog" aria-modal="true"></div>';
    panel.querySelector(".workshop-backdrop").addEventListener("click", close);
    document.body.appendChild(panel);
    return panel;
  }

  function close() {
    if (panel) panel.hidden = true;
    current = null;
  }

  function placeNotice(card, note) {
    var actions = card.querySelector(".invoice-top-actions");
    if (actions && actions.parentNode === card) actions.insertAdjacentElement("afterend", note);
    else card.appendChild(note);
    if (note.scrollIntoView) note.scrollIntoView({ block: "nearest" });
  }

  function showError(card, message) {
    var note = card.querySelector(".workshop-error");
    if (!note) {
      note = el("p", { className: "workshop-error" });
      placeNotice(card, note);
    }
    note.className = "workshop-error";
    note.textContent = message;
    placeNotice(card, note);
  }

  function showNote(card, message) {
    var note = card.querySelector(".workshop-error");
    if (!note) {
      note = el("p", { className: "workshop-note" });
      placeNotice(card, note);
    }
    note.className = "workshop-note workshop-sent";
    note.textContent = message;
    placeNotice(card, note);
  }

  function button(label, handler) {
    var node = el("button", { type: "button", text: label });
    node.addEventListener("click", handler);
    return node;
  }

  function link(label, href) {
    return el("a", { href: href, text: label });
  }

  function openJob(enquiryId) {
    api("GET", enquiryId).then(function (data) {
      if (!data.job_sheet) {
        return api("POST", { action: "create_job_sheet", enquiry_id: enquiryId }).then(function () {
          return api("GET", enquiryId);
        });
      }
      return data;
    }).then(renderJob).catch(function (error) {
      window.alert(error.message === "auth" ? "That password was not accepted." : error.message);
    });
  }

  function openInvoice(enquiryId, fromJobSheet) {
    api("GET", enquiryId).then(function (data) {
      if (!data.invoice || data.invoice.status === "Void") {
        return api("POST", {
          action: "create_invoice",
          enquiry_id: enquiryId,
          from_job_sheet: !!fromJobSheet
        }).then(function () { return api("GET", enquiryId); });
      }
      return data;
    }).then(renderInvoice).catch(function (error) {
      window.alert(error.message === "auth" ? "That password was not accepted." : error.message);
    });
  }

  function renderJob(data) {
    var job = data.job_sheet;
    current = data;
    var host = ensurePanel();
    var card = host.querySelector(".workshop-card");
    card.textContent = "";
    card.appendChild(el("h2", { text: "Job sheet " + job.reference }));
    card.appendChild(el("p", { className: "workshop-note", text: "Status: " + job.status }));
    card.appendChild(el("p", { className: "workshop-note", text: "Enquiry date: " + text(job.enquiry_date) }));
    var locked = job.status === "Locked";
    var grid = el("div", { className: "workshop-grid" });
    var fields = {
      customer_name: input("customer_name", "text", job.customer_name),
      customer_phone: input("customer_phone", "tel", job.customer_phone),
      customer_email: input("customer_email", "email", job.customer_email),
      vehicle: input("vehicle", "text", job.vehicle),
      registration: input("registration", "text", job.registration),
      service: input("service", "text", job.service),
      booking_at: input("booking_at", "datetime-local", localValue(job.booking_at)),
      drop_off_at: input("drop_off_at", "datetime-local", localValue(job.drop_off_at)),
      collection_at: input("collection_at", "datetime-local", localValue(job.collection_at)),
      technician: input("technician", "text", job.technician),
      mileage_in: input("mileage_in", "number", job.mileage_in),
      mileage_out: input("mileage_out", "number", job.mileage_out),
      technician_signoff: input("technician_signoff", "text", job.technician_signoff),
      customer_signoff: input("customer_signoff", "text", job.customer_signoff)
    };
    var address = input("customer_address", "textarea", job.customer_address);
    var inspection = input("inspection_notes", "textarea", job.inspection_notes);
    var work = input("work_notes", "textarea", job.work_notes);
    var courtesy = el("select");
    ["Yes", "No"].forEach(function (choice) {
      var option = el("option", { value: choice, text: choice });
      courtesy.appendChild(option);
    });
    courtesy.value = job.courtesy_car ? "Yes" : "No";
    var status = el("select");
    ["Draft", "In Progress", "Completed"].forEach(function (choice) {
      status.appendChild(el("option", { value: choice, text: choice }));
    });
    status.value = job.status === "Locked" ? "Completed" : job.status;
    Object.keys(fields).forEach(function (key) {
      fields[key].disabled = locked;
      grid.appendChild(field(key.replace(/_/g, " "), fields[key]));
    });
    courtesy.disabled = locked;
    status.disabled = locked;
    address.disabled = locked;
    inspection.disabled = locked;
    work.disabled = locked;
    grid.appendChild(field("Courtesy car", courtesy));
    grid.appendChild(field("Status", status));
    var addressWrap = field("Address", address);
    addressWrap.className = "is-wide";
    var inspectionWrap = field("Inspection notes", inspection);
    inspectionWrap.className = "is-wide";
    var workWrap = field("Job description", work);
    workWrap.className = "is-wide";
    grid.appendChild(addressWrap);
    grid.appendChild(inspectionWrap);
    grid.appendChild(workWrap);
    card.appendChild(grid);

    var checklist = el("div", { className: "is-wide" });
    checklist.appendChild(el("h3", { text: "Checklist" }));
    (job.checklist || []).forEach(function (item, index) {
      var label = el("label");
      var box = el("input", { type: "checkbox" });
      box.checked = !!(item && item.done);
      box.disabled = locked;
      box.dataset.index = String(index);
      label.appendChild(box);
      label.appendChild(document.createTextNode(" " + text(item && item.label)));
      checklist.appendChild(label);
    });
    card.appendChild(checklist);

    var extras = el("div");
    extras.appendChild(el("h3", { text: "Extras" }));
    var extraList = el("div", { id: "workshop-extras" });
    function addExtra(item) {
      var row = el("div", { className: "workshop-grid" });
      row.appendChild(field("Description", input("description", "text", item && item.description)));
      row.appendChild(field("Qty", input("qty", "number", item && item.qty != null ? item.qty : 1)));
      row.appendChild(field("Unit price", input("unit_price", "number", item && item.unit_price != null ? item.unit_price : 0)));
      extraList.appendChild(row);
    }
    (job.extras || []).forEach(addExtra);
    extras.appendChild(extraList);
    if (!locked) extras.appendChild(button("Add extra", function () { addExtra(null); }));
    card.appendChild(extras);

    function payload() {
      var body = {
        action: "save_job_sheet",
        enquiry_id: job.enquiry_id,
        status: status.value,
        courtesy_car: courtesy.value === "Yes",
        customer_address: address.value,
        inspection_notes: inspection.value,
        work_notes: work.value,
        checklist: Array.prototype.map.call(checklist.querySelectorAll("input[type=checkbox]"), function (box, index) {
          return { label: (job.checklist[index] && job.checklist[index].label) || "", done: box.checked };
        }),
        extras: Array.prototype.map.call(extraList.children, function (row) {
          var inputs = row.querySelectorAll("input");
          return { description: inputs[0].value, qty: inputs[1].value, unit_price: inputs[2].value };
        })
      };
      Object.keys(fields).forEach(function (key) { body[key] = fields[key].value; });
      return body;
    }

    var toolbar = el("div", { className: "workshop-toolbar" });
    if (!locked) {
      toolbar.appendChild(button("Save job sheet", function () {
        api("POST", payload()).then(function () { return api("GET", job.enquiry_id); }).then(renderJob).catch(function (error) {
          showError(card, error.message);
        });
      }));
    }
    toolbar.appendChild(link("Print / Save PDF", "/enquiries/" + encodeURIComponent(job.enquiry_id) + "/job-sheet"));
    if (job.status === "Completed" || job.status === "Locked") {
      toolbar.appendChild(button("Create invoice", function () { openInvoice(job.enquiry_id, true); }));
    }
    toolbar.appendChild(button("Close", close));
    card.appendChild(toolbar);
    host.hidden = false;
  }

  function companyHeader(settings) {
    var source = settings || {};
    var header = el("div", { className: "invoice-company" });
    var plate = el("div", { className: "invoice-logo-plate" });
    var logo = el("img", {
      src: "/images/logo.png",
      alt: "FX Detailing",
      width: "180",
      height: "25"
    });
    plate.appendChild(logo);
    var copy = el("div", { className: "invoice-company-copy" });
    copy.appendChild(el("strong", { text: source.company_name || "FX Detailing Ltd" }));
    if (source.company_number) copy.appendChild(el("p", { text: "Company number: " + source.company_number }));
    copy.appendChild(el("p", { text: source.trading_address || "The Barn, Westcoats Farm, Stan Hill, Charlwood, Surrey, RH6 0ES" }));
    header.appendChild(plate);
    header.appendChild(copy);
    return header;
  }

  function invoiceHeaderSource(data, invoice) {
    var settings = (data && data.settings) || {};
    var payment = (invoice && invoice.payment) || {};
    return {
      company_name: settings.company_name || payment.company_name,
      company_number: settings.company_number || payment.company_number,
      trading_address: settings.trading_address || payment.trading_address,
      vat_note: settings.vat_note || payment.vat_note || (invoice && invoice.vat_note)
    };
  }

  function renderInvoice(data) {
    var invoice = data.invoice;
    current = data;
    var host = ensurePanel();
    var card = host.querySelector(".workshop-card");
    card.textContent = "";
    card.appendChild(companyHeader(invoiceHeaderSource(data, invoice)));
    card.appendChild(el("h2", { text: "Invoice " + invoice.reference }));
    card.appendChild(el("p", { className: "workshop-note", text: "Status: " + invoice.status + ". This invoice does not include VAT." }));
    var topActions = el("div", { className: "invoice-top-actions" });
    var printButton = button("Print / Save PDF (A4)", function () {
      window.location.href = "/enquiries/" + encodeURIComponent(invoice.enquiry_id) + "/invoice";
    });
    printButton.className = "invoice-print-action";
    topActions.appendChild(printButton);
    var locked = invoice.status !== "Draft";
    function emailInvoice(event) {
      var sendButton = event.currentTarget;
      if (invoice.status === "Draft") {
        showError(card, "Issue the invoice first. Then press Email invoice to send it to the customer.");
        return;
      }
      if (invoice.status !== "Issued" && invoice.status !== "Paid") {
        showError(card, "Only an issued or paid invoice can be emailed.");
        return;
      }
      var email = text(invoice.customer_email).trim();
      if (!email) {
        showError(card, "Add a customer email address before emailing this invoice.");
        return;
      }
      var confirmed = window.confirm("Email invoice " + invoice.reference + " to " + text(invoice.customer_name) + " at " + email + "?");
      if (!confirmed) return;
      sendButton.disabled = true;
      sendButton.textContent = "Sending…";
      api("POST", {
        action: "email_invoice",
        enquiry_id: invoice.enquiry_id,
        confirm_email: email
      }).then(function (result) {
        sendButton.disabled = false;
        sendButton.textContent = "Email invoice";
        showNote(card, "Invoice emailed to " + (result.emailed_to || email) + ".");
      }).catch(function (error) {
        sendButton.disabled = false;
        sendButton.textContent = "Email invoice";
        showError(card, error.message === "auth" ? "That password was not accepted." : error.message);
      });
    }
    var emailButton = button("Email invoice", emailInvoice);
    emailButton.className = "invoice-print-action invoice-email-action";
    topActions.appendChild(emailButton);
    card.appendChild(topActions);
    if (invoice.status === "Draft") {
      card.appendChild(el("p", { className: "workshop-note", text: "Issue the invoice, then press Email invoice. Nothing is sent until you confirm." }));
    } else if (invoice.customer_email) {
      card.appendChild(el("p", { className: "workshop-note", text: "Email invoice sends this invoice to " + invoice.customer_email + " after you confirm." }));
    }
    var grid = el("div", { className: "workshop-grid" });
    var fields = {
      customer_name: input("customer_name", "text", invoice.customer_name),
      customer_phone: input("customer_phone", "tel", invoice.customer_phone),
      customer_email: input("customer_email", "email", invoice.customer_email),
      vehicle: input("vehicle", "text", invoice.vehicle),
      registration: input("registration", "text", invoice.registration),
      service: input("service", "text", invoice.service),
      issue_date: input("issue_date", "date", invoice.issue_date),
      due_date: input("due_date", "date", invoice.due_date || invoice.issue_date),
      deposit_paid: input("deposit_paid", "number", invoice.deposit_paid != null ? invoice.deposit_paid : 0),
      payment_method: input("payment_method", "text", invoice.payment_method),
      payment_reference: input("payment_reference", "text", invoice.payment_reference)
    };
    fields.deposit_paid.step = "0.01";
    fields.deposit_paid.min = "0";
    var address = input("customer_address", "textarea", invoice.customer_address);
    Object.keys(fields).forEach(function (key) {
      fields[key].disabled = locked && key !== "payment_method" && key !== "payment_reference";
      if (locked && (key === "payment_method" || key === "payment_reference")) fields[key].disabled = invoice.status === "Void" || invoice.status === "Paid";
      grid.appendChild(field(key.replace(/_/g, " "), fields[key]));
    });
    address.disabled = locked;
    var addressWrap = field("Address", address);
    addressWrap.className = "is-wide";
    grid.appendChild(addressWrap);
    card.appendChild(grid);

    var lines = el("div", { id: "workshop-lines" });
    var descriptions = ((data.settings && data.settings.invoice_descriptions) || []).slice();
    function fillDescriptionSelect(select, selected) {
      select.textContent = "";
      select.appendChild(el("option", { value: "", text: "Choose a saved description" }));
      descriptions.forEach(function (entry) {
        var option = el("option", { value: entry, text: entry.split("\n")[0] });
        if (entry === selected) option.selected = true;
        select.appendChild(option);
      });
    }
    function refreshDescriptionSelects() {
      Array.prototype.forEach.call(lines.querySelectorAll("select[name=description_choice]"), function (select) {
        fillDescriptionSelect(select, "");
      });
    }
    function addLine(item) {
      var row = el("div", { className: "workshop-line" });
      var choice = el("select", { name: "description_choice" });
      var description = input("description", "textarea", item && item.description);
      var qty = input("qty", "number", item && item.qty != null ? item.qty : 1);
      var price = input("unit_price", "number", item && item.unit_price != null ? item.unit_price : 0);
      fillDescriptionSelect(choice, item && item.description);
      choice.disabled = locked;
      description.disabled = locked;
      qty.disabled = locked;
      price.disabled = locked;
      qty.addEventListener("input", refreshTotal);
      price.addEventListener("input", refreshTotal);
      choice.addEventListener("change", function () {
        if (choice.value) description.value = choice.value;
      });
      row.appendChild(field("Saved description", choice));
      var descriptionWrap = field("Description", description);
      descriptionWrap.className = "is-wide";
      row.appendChild(descriptionWrap);
      row.appendChild(field("Qty", qty));
      row.appendChild(field("Unit price", price));
      if (!locked) {
        row.appendChild(button("Save description", function () {
          var value = description.value.trim();
          if (!value) return;
          if (descriptions.indexOf(value) === -1) descriptions.push(value);
          api("POST", { action: "save_settings", invoice_descriptions: descriptions }).then(function () {
            refreshDescriptionSelects();
            choice.value = value;
          }).catch(function (error) { showError(card, error.message); });
        }));
      }
      lines.appendChild(row);
    }
    function refreshTotal() {
      var sum = 0;
      Array.prototype.forEach.call(lines.children, function (row) {
        var qty = money(row.querySelector("input[name=qty]").value);
        var price = money(row.querySelector("input[name=unit_price]").value);
        sum += qty * price;
      });
      totalNote.textContent = "Total: £" + money(sum).toFixed(2);
    }
    var totalNote = el("p", { text: "Total: £0.00" });
    (invoice.line_items || []).forEach(addLine);
    card.appendChild(el("h3", { text: "Line items" }));
    card.appendChild(lines);
    if (!locked) card.appendChild(button("Add line", function () {
      addLine(null);
      refreshTotal();
    }));
    card.appendChild(totalNote);
    refreshTotal();

    var settings = data.settings || {};
    var bank = el("div", { className: "workshop-grid" });
    var bankFields = {
      bank_name: input("bank_name", "text", settings.bank_name),
      bank_account_name: input("bank_account_name", "text", settings.bank_account_name),
      bank_sort_code: input("bank_sort_code", "text", settings.bank_sort_code),
      bank_account_number: input("bank_account_number", "text", settings.bank_account_number),
      bank_address: input("bank_address", "text", settings.bank_address),
      iban: input("iban", "text", settings.iban),
      swift: input("swift", "text", settings.swift),
      company_number: input("company_number", "text", settings.company_number)
    };
    Object.keys(bankFields).forEach(function (key) {
      bankFields[key].disabled = locked;
      bank.appendChild(field(key.replace(/_/g, " "), bankFields[key]));
    });
    var terms = input("payment_terms", "textarea", settings.payment_terms);
    terms.disabled = locked;
    var termsWrap = field("Payment terms", terms);
    termsWrap.className = "is-wide";
    bank.appendChild(termsWrap);
    card.appendChild(el("h3", { text: "Payment details" }));
    card.appendChild(bank);

    function linePayload() {
      return Array.prototype.map.call(lines.children, function (row) {
        return {
          description: row.querySelector("textarea[name=description]").value,
          qty: row.querySelector("input[name=qty]").value,
          unit_price: row.querySelector("input[name=unit_price]").value
        };
      });
    }

    function rememberDescriptions() {
      linePayload().forEach(function (item) {
        var value = String(item.description || "").trim();
        if (value && descriptions.indexOf(value) === -1) descriptions.push(value);
      });
      return descriptions;
    }

    function saveSettings() {
      return api("POST", {
        action: "save_settings",
        bank_name: bankFields.bank_name.value,
        bank_account_name: bankFields.bank_account_name.value,
        bank_sort_code: bankFields.bank_sort_code.value,
        bank_account_number: bankFields.bank_account_number.value,
        bank_address: bankFields.bank_address.value,
        iban: bankFields.iban.value,
        swift: bankFields.swift.value,
        company_number: bankFields.company_number.value,
        payment_terms: terms.value
      });
    }

    var toolbar = el("div", { className: "workshop-toolbar" });
    if (!locked) {
      toolbar.appendChild(button("Save draft", function () {
        var body = {
          action: "save_invoice",
          enquiry_id: invoice.enquiry_id,
          customer_address: address.value,
          line_items: linePayload()
        };
        Object.keys(fields).forEach(function (key) { body[key] = fields[key].value; });
        saveSettings().then(function () {
          return api("POST", { action: "save_settings", invoice_descriptions: rememberDescriptions() }).catch(function () { return null; });
        }).then(function () { return api("POST", body); }).then(function () {
          return api("GET", invoice.enquiry_id);
        }).then(renderInvoice).catch(function (error) { showError(card, error.message); });
      }));
      function issueInvoice() {
        var body = {
          action: "save_invoice",
          enquiry_id: invoice.enquiry_id,
          customer_address: address.value,
          line_items: linePayload()
        };
        Object.keys(fields).forEach(function (key) { body[key] = fields[key].value; });
        saveSettings().then(function () {
          return api("POST", { action: "save_settings", invoice_descriptions: rememberDescriptions() }).catch(function () { return null; });
        }).then(function () { return api("POST", body); }).then(function () {
          return api("POST", { action: "issue_invoice", enquiry_id: invoice.enquiry_id });
        }).then(function () { return api("GET", invoice.enquiry_id); }).then(renderInvoice).catch(function (error) {
          showError(card, error.message);
        });
      }
      var issueTop = button("Issue invoice", issueInvoice);
      issueTop.className = "invoice-print-action";
      topActions.appendChild(issueTop);
      toolbar.appendChild(button("Issue invoice", issueInvoice));
    }
    if (invoice.status === "Issued") {
      toolbar.appendChild(button("Mark paid", function () {
        api("POST", {
          action: "pay_invoice",
          enquiry_id: invoice.enquiry_id,
          payment_method: fields.payment_method.value,
          payment_reference: fields.payment_reference.value
        }).then(function () { return api("GET", invoice.enquiry_id); }).then(renderInvoice).catch(function (error) {
          showError(card, error.message);
        });
      }));
    }
    if (invoice.status === "Issued" || invoice.status === "Paid") {
      toolbar.appendChild(button("Void invoice", function () {
        api("POST", { action: "void_invoice", enquiry_id: invoice.enquiry_id }).then(function () {
          return api("GET", invoice.enquiry_id);
        }).then(renderInvoice).catch(function (error) { showError(card, error.message); });
      }));
    }
    if (invoice.status !== "Draft") {
      toolbar.appendChild(button("Clone to draft", function () {
        api("POST", { action: "clone_invoice", enquiry_id: invoice.enquiry_id }).then(function () {
          return api("GET", invoice.enquiry_id);
        }).then(renderInvoice).catch(function (error) { showError(card, error.message); });
      }));
    }
    toolbar.appendChild(button("Email invoice", emailInvoice));
    toolbar.appendChild(button("Print / Save PDF (A4)", function () {
      window.location.href = "/enquiries/" + encodeURIComponent(invoice.enquiry_id) + "/invoice";
    }));
    toolbar.appendChild(button("Close", close));
    card.appendChild(toolbar);
    host.hidden = false;
  }

  function actionButton(label, row, priority, handler) {
    var node = el("button", { type: "button", text: label });
    if (priority) node.className = "is-priority";
    node.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      handler(String(row.id));
    });
    node.addEventListener("mousedown", function (event) { event.stopPropagation(); });
    return node;
  }

  window.FXWorkshop = {
    decorateRow: function (tr, row) {
      var cell = tr.querySelector("td.inbox-status-col");
      if (!cell || !row || row.id == null) return;
      var host = cell.querySelector(".inbox-row-actions") || cell;
      var actions = el("div", { className: "workshop-actions" });
      var soon = row.status === "Booking Soon" || row.status === "Booked";
      actions.appendChild(actionButton("Job Sheet", row, soon, openJob));
      actions.appendChild(actionButton("Invoice", row, false, function (id) { openInvoice(id, false); }));
      host.appendChild(actions);
    },
    decoratePopup: function (row) {
      var toolbar = document.querySelector("#inbox-popup .inbox-popup-toolbar");
      if (!toolbar || !row || row.id == null) return;
      var old = toolbar.querySelector(".workshop-actions");
      if (old) old.remove();
      var actions = el("div", { className: "workshop-actions" });
      var soon = row.status === "Booking Soon" || row.status === "Booked";
      actions.appendChild(actionButton("Job Sheet", row, soon, openJob));
      actions.appendChild(actionButton("Invoice", row, false, function (id) { openInvoice(id, false); }));
      toolbar.insertBefore(actions, toolbar.firstChild);
    }
  };
})();
