using System.Text;
using UglyToad.PdfPig;
using UglyToad.PdfPig.Content;

if (args.Length < 2) { Console.Error.WriteLine("usage: PdfExtract <input.pdf> <output.txt>"); return 2; }
var input = args[0]; var output = args[1];
var sb = new StringBuilder();
using var doc = PdfDocument.Open(input);
int pageNo = 0;
foreach (var page in doc.GetPages()) {
    pageNo++;
    sb.AppendLine($"\n===== PAGE {pageNo} =====\n");
    foreach (var word in page.GetWords()) {
        sb.Append(word.Text);
        sb.Append(' ');
    }
    sb.AppendLine();
}
File.WriteAllText(output, sb.ToString(), new UTF8Encoding(false));
Console.WriteLine($"{Path.GetFileName(input)}: {pageNo} pages");
return 0;
