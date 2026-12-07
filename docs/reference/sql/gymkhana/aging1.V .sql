CREATE view [dbo].[aging1] as
SELECT        aging.memberId + '  ' + tblMembers.FullName as name, FacilityName, SUM(Amount) AS Amount
FROM            aging inner join
tblMembers on aging.memberId=tblMembers.MemberId
GROUP BY  aging.memberId + '  ' + tblMembers.FullName, FacilityName
