CREATE VIEW dbo.vwChartofAcc
AS
SELECT        gl_code, gl_desc
FROM            CompAccounts.dbo.ChartofAcct
WHERE        (gl_Year = '2025-2026')
