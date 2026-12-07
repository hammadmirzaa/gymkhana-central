CREATE VIEW dbo.VIEWattandance
AS
SELECT     dbo.Attand.Cdate, dbo.Attand.MemberId, dbo.Membership.Name, dbo.Attand.Issuedate, dbo.Attand.Expdate, dbo.Attand.Pool, dbo.Attand.Gym, 
                      dbo.Attand.AttandTime
FROM         dbo.Attand INNER JOIN
                      dbo.Membership ON dbo.Attand.MemberId = dbo.Membership.MemberId
