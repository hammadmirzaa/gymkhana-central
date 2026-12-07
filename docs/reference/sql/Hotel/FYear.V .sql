create view FYear as
select right(year(startyear),2) + '-' + right(year(endyear),2) as FYear  from compaccounts.dbo.setup
