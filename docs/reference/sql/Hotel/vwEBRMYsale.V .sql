CREATE VIEW dbo.vwEBRMYsale
AS
SELECT     dbo.vwDeparmentSalemonthly.Sale AS MonthlySale, dbo.vwEBRDepartmentSum.Sale AS YearlySale, dbo.vwEBRDepartmentSum.Department
FROM         dbo.vwDeparmentSalemonthly RIGHT OUTER JOIN
                      dbo.vwEBRDepartmentSum ON dbo.vwDeparmentSalemonthly.Department = dbo.vwEBRDepartmentSum.Department
