CREATE VIEW dbo.VIEWMembership
AS
SELECT     dbo.Membership.Cdate, dbo.Membership.MemberId, dbo.Membership.Name, dbo.Package.PackName
FROM         dbo.Membership INNER JOIN
                      dbo.Registration ON dbo.Membership.MemberId = dbo.Registration.MemberId INNER JOIN
                      dbo.Package ON dbo.Registration.Packcode = dbo.Package.Packcode
