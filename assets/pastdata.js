$(document).ready(function () {
	var allowedTime = localStorage.getItem("allowPastData");
	var isValid = allowedTime && (Date.now() - Number(allowedTime) < 10000);
	localStorage.removeItem("allowPastData");
	if (isValid) { $("#redirect-overlay").hide(); $("#main-content").fadeIn(200); } else { $("#main-content").hide(); $("#redirect-overlay").css("display", "block").hide().fadeIn(200); setTimeout(function () { window.location.replace("/"); }, 5000); }
});
var source = "aHR0cHM6Ly9kb2NzLmdvb2dsZS5jb20vc3ByZWFkc2hlZXRzL2QvMUQ0aDlOblJpTjF4dl9UbEwxVFBjUDRKdWNGMTJXX1F5OWRPak9xckNMR2svZXhwb3J0P2Zvcm1hdD14bHN4";
let sourceWorkbook = null;
function setStatus(message){$("#status").html(message);}
async function loadWorkbook(){
	try {		
		setStatus("Loading ...");		
		var response = await fetch(atob(source));		
		if(!response.ok){ throw new Error("Unable to access data."); }
		var buffer = await response.arrayBuffer();		
		sourceWorkbook = new ExcelJS.Workbook();
		await sourceWorkbook.xlsx.load(buffer);
		populateMonths();
		setStatus("");
	} catch(error) { console.error(error); setStatus("Error loading data."); }
}
function populateMonths(){		
	var select = $("#monthList");
	select.empty();
	var sheetNames = sourceWorkbook.worksheets.map(sheet => sheet.name).reverse();
	sheetNames.forEach(function(sheetName){
		select.append(`<option value="${sheetName}">${sheetName}</option>`);
	});
	select.select2({placeholder:"Select Month(s)",allowClear:true});
}		
$("#selectAllBtn").click(function(){		
	var allValues = [];
	$("#monthList option").each(function(){ allValues.push($(this).val()); });$("#monthList").val(allValues).trigger("change");
});
$("#clearBtn").click(function(){ $("#monthList").val(null).trigger("change"); });		
$("#downloadBtn").click(async function(){		
	var selectedSheets = $("#monthList").val();		
	if(!selectedSheets || selectedSheets.length === 0){
		alert("Please select at least one month."); 
		return;
	}
	try {
		setStatus("Generating Data File ...");
		var response = await fetch(atob(source));
		var buffer = await response.arrayBuffer();
		var exportWorkbook = new ExcelJS.Workbook();
		await exportWorkbook.xlsx.load(buffer);
		var sheetsToRemove = [];
		exportWorkbook.eachSheet(function(sheet){if(!selectedSheets.includes(sheet.name)){sheetsToRemove.push(sheet);}});
		sheetsToRemove.forEach(function(sheet){exportWorkbook.removeWorksheet(sheet.id);});
		var outBuffer = await exportWorkbook.xlsx.writeBuffer();
		var blob = new Blob([outBuffer], {type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
		var now = new Date().toLocaleString('sv-SE',{timeZone:'Asia/Kolkata'}).replace(/\D/g, '');
		var filename = "Smart_Metering_Statistics_History_" + now + ".xlsx";
		var downloadUrl = window.URL.createObjectURL(blob);
		var a = document.createElement('a');
		a.href = downloadUrl;
		a.download = filename;
		document.body.appendChild(a);
		a.click();
		document.body.removeChild(a);
		window.URL.revokeObjectURL(downloadUrl);
		setStatus("Download Successful.");
	} catch(error) { console.error(error); setStatus("Error generating file.");}
});
$(document).ready(function(){ loadWorkbook(); });
